import { randomUUID } from "node:crypto";
import { type AuthSessionResponse, type AuthTokens, type AuthUser } from "@fullstack/shared";
import { ForbiddenException, Injectable, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import { type User } from "@prisma/client";
import * as bcrypt from "bcryptjs";

import { RedisService } from "../redis/redis.service";
import { UsersService } from "../users/users.service";
import type { JwtAccessPayload, JwtRefreshPayload, RequestUser } from "./auth.types";
import type { LoginDto } from "./dto/login.dto";
import type { RefreshTokenDto } from "./dto/refresh-token.dto";
import type { RegisterDto } from "./dto/register.dto";

@Injectable()
export class AuthService {
	private readonly accessSecret: string;
	private readonly refreshSecret: string;
	private readonly accessTtlSeconds: number;
	private readonly refreshTtlSeconds: number;
	private readonly saltRounds: number;

	constructor(
		private readonly usersService: UsersService,
		private readonly jwtService: JwtService,
		private readonly redisService: RedisService,
		configService: ConfigService,
	) {
		/**
		 * 目标：在服务初始化时拿到鉴权所需全部配置。
		 * 输入：ConfigService。
		 * 关键步骤：一次性读取 secret、ttl、加密轮数。
		 * 安全点：使用 getOrThrow，配置缺失时在启动期直接失败。
		 * 常见坑：把配置读取散落到各方法，后续维护容易漏改或读到不一致值。
		 */
		this.accessSecret = configService.getOrThrow<string>("JWT_ACCESS_SECRET");
		this.refreshSecret = configService.getOrThrow<string>("JWT_REFRESH_SECRET");
		this.accessTtlSeconds = configService.getOrThrow<number>("JWT_ACCESS_TTL_SECONDS");
		this.refreshTtlSeconds = configService.getOrThrow<number>("JWT_REFRESH_TTL_SECONDS");
		this.saltRounds = configService.getOrThrow<number>("BCRYPT_SALT_ROUNDS");
	}

	/**
	 * 目标：完成用户注册并立即返回登录会话。
	 * 输入：RegisterDto（email/name/password）。
	 * 关键步骤：密码哈希 -> 创建用户 -> 签发会话。
	 * 安全点：密码只存 hash；邮箱统一小写。
	 * 常见坑：把明文密码入库，或因邮箱大小写导致重复账号。
	 */
	async register(input: RegisterDto): Promise<AuthSessionResponse> {
		// 1) 先对明文密码做哈希，数据库永远不保存明文密码。
		const passwordHash = await bcrypt.hash(input.password, this.saltRounds);

		// 2) 创建用户时统一转小写邮箱，避免大小写差异引发账号冲突。
		const user = await this.usersService.createUser({
			email: input.email.toLowerCase(),
			name: input.name,
			passwordHash,
		});

		// 3) 注册即登录，直接返回会话对象给前端。
		return this.issueSession(user);
	}

	/**
	 * 目标：校验登录信息并签发新会话。
	 * 输入：LoginDto（email/password）。
	 * 关键步骤：按邮箱查用户 -> 比对密码 -> 返回会话。
	 * 安全点：统一错误文案避免账号枚举；密码对比走 bcrypt.compare。
	 * 常见坑：返回“用户不存在/密码错误”两种文案，泄漏账号存在性。
	 */
	async login(input: LoginDto): Promise<AuthSessionResponse> {
		// 1) 邮箱统一小写后查询，提升账号识别一致性。
		const user = await this.usersService.findByEmail(input.email.toLowerCase());
		if (!user) {
			throw new UnauthorizedException("邮箱或密码错误");
		}

		// 2) 使用 bcrypt 安全比较明文密码与 hash。
		const passwordMatched = await bcrypt.compare(input.password, user.passwordHash);
		if (!passwordMatched) {
			throw new UnauthorizedException("邮箱或密码错误");
		}

		// 3) 校验通过后签发 access + refresh 会话。
		return this.issueSession(user);
	}

	/**
	 * 目标：使用 refresh token 续签并轮转会话。
	 * 输入：RefreshTokenDto（refreshToken）。
	 * 关键步骤：验签 -> 查 Redis 会话 -> hash 比对 -> 删除旧 jti -> 签发新 token。
	 * 安全点：refresh token 轮转（rotation）+ Redis 存 hash。
	 * 常见坑：只验 JWT 不查 Redis，导致已吊销 token 仍可使用。
	 */
	async refresh(input: RefreshTokenDto): Promise<AuthTokens> {
		// 1) 先验证 refresh token 的签名、过期、类型。
		const payload = await this.verifyRefreshToken(input.refreshToken);
		const key = this.refreshTokenKey(payload.sub, payload.jti);

		// 2) Redis 查询会话记录，不存在说明该 refresh 已失效或已轮转。
		const tokenHash = await this.redisService.get(key);
		if (!tokenHash) {
			throw new ForbiddenException("Refresh token 已失效");
		}

		// 3) 用客户端传入 token 与 Redis hash 比对，防止伪造 token。
		const valid = await bcrypt.compare(input.refreshToken, tokenHash);
		if (!valid) {
			throw new ForbiddenException("Refresh token 校验失败");
		}

		// 4) 先删除旧 jti，防止同一个 refresh token 被重复使用（重放攻击）。
		await this.redisService.del(key);

		// 5) 再确认用户仍然存在，避免删除账号后还能续签。
		const user = await this.usersService.findById(payload.sub);
		if (!user) {
			throw new UnauthorizedException("用户不存在");
		}

		// 6) 返回新 access + 新 refresh（新的 jti）。
		return this.issueTokens(user);
	}

	/**
	 * 目标：主动注销当前会话。
	 * 输入：当前登录用户（access token 上下文）+ refresh token。
	 * 关键步骤：验签 refresh -> 校验用户归属 -> 删除 Redis 会话。
	 * 安全点：必须保证 refresh token 属于当前用户。
	 * 常见坑：只验 token 不验用户归属，可能误删其他用户会话。
	 */
	async logout(currentUser: RequestUser, input: RefreshTokenDto): Promise<{ success: true }> {
		// 1) 验证 refresh token 本身是否有效。
		const payload = await this.verifyRefreshToken(input.refreshToken);

		// 2) 校验 token 是否属于当前登录用户。
		if (payload.sub !== currentUser.id) {
			throw new ForbiddenException("不允许操作其他用户会话");
		}

		// 3) 删除 Redis 会话后，该 refresh token 不能再用于续签。
		await this.redisService.del(this.refreshTokenKey(payload.sub, payload.jti));

		return { success: true };
	}

	/**
	 * 目标：返回当前用户的最新资料。
	 * 输入：userId（来自 request.user）。
	 * 关键步骤：数据库回源 -> 映射 DTO。
	 * 安全点：不直接信任 JWT 内历史快照信息。
	 * 常见坑：直接返回 JWT 里的 name/role，导致资料变更后前端看到旧数据。
	 */
	async getProfile(userId: number): Promise<AuthUser> {
		// 1) 每次回源数据库，保证拿到最新用户状态。
		const user = await this.usersService.findById(userId);
		if (!user) {
			throw new UnauthorizedException("用户不存在");
		}

		// 2) 映射为对外 DTO，屏蔽内部字段。
		return this.toAuthUser(user);
	}

	/**
	 * 目标：组装标准会话结构（user + tokens）。
	 * 输入：数据库用户实体。
	 * 关键步骤：签发 tokens -> 映射 user -> 返回统一结构。
	 * 安全点：不返回敏感字段（如 passwordHash）。
	 * 常见坑：前后端会话结构不一致，导致状态管理混乱。
	 */
	private async issueSession(user: User): Promise<AuthSessionResponse> {
		const tokens = await this.issueTokens(user);

		return {
			user: this.toAuthUser(user),
			tokens,
		};
	}

	/**
	 * 目标：签发 access/refresh 并持久化 refresh 会话。
	 * 输入：数据库用户实体。
	 * 关键步骤：构造 payload -> 并行签发 -> refresh hash 入 Redis。
	 * 安全点：refresh 带 jti，Redis 只存 hash。
	 * 常见坑：把 refresh 明文存 Redis 或数据库，泄漏风险高。
	 */
	private async issueTokens(user: User): Promise<AuthTokens> {
		// 1) access token 负载：给业务鉴权使用，生命周期短。
		const accessPayload: JwtAccessPayload = {
			sub: user.id,
			email: user.email,
			role: user.role,
			tokenType: "access",
		};

		// 2) refresh token 负载：额外包含 jti，用于精准吊销和轮转。
		const refreshPayload: JwtRefreshPayload = {
			sub: user.id,
			email: user.email,
			role: user.role,
			jti: randomUUID(),
			tokenType: "refresh",
		};

		// 3) access 与 refresh 并行签发，降低总耗时。
		const [accessToken, refreshToken] = await Promise.all([
			this.jwtService.signAsync(accessPayload, {
				secret: this.accessSecret,
				expiresIn: `${this.accessTtlSeconds}s`,
			}),
			this.jwtService.signAsync(refreshPayload, {
				secret: this.refreshSecret,
				expiresIn: `${this.refreshTtlSeconds}s`,
			}),
		]);

		// 4) Redis 保存 refresh hash，降低明文泄漏风险。
		const refreshHash = await bcrypt.hash(refreshToken, this.saltRounds);

		// 5) 过期时间与 refresh token TTL 对齐，避免无效会话残留。
		await this.redisService.setEx(
			this.refreshTokenKey(user.id, refreshPayload.jti),
			this.refreshTtlSeconds,
			refreshHash,
		);

		return {
			accessToken,
			refreshToken,
		};
	}

	/**
	 * 目标：严格校验 refresh token。
	 * 输入：refresh token 字符串。
	 * 关键步骤：refresh secret 验签 -> tokenType 校验。
	 * 安全点：访问令牌(access)不能冒充刷新令牌(refresh)。
	 * 常见坑：只验签不过滤 tokenType，导致 token 混用。
	 */
	private async verifyRefreshToken(token: string): Promise<JwtRefreshPayload> {
		try {
			// 1) 仅使用 refresh secret 进行验签。
			const payload = await this.jwtService.verifyAsync<JwtRefreshPayload>(token, {
				secret: this.refreshSecret,
			});

			// 2) 显式检查 tokenType，避免 access token 混入 refresh 流程。
			if (payload.tokenType !== "refresh") {
				throw new UnauthorizedException("Token 类型错误");
			}

			return payload;
		} catch {
			// 统一错误文案，避免向外暴露过多内部细节。
			throw new UnauthorizedException("Refresh token 非法或已过期");
		}
	}

	/**
	 * 目标：将数据库实体转换为对外用户 DTO。
	 * 输入：User 实体。
	 * 关键步骤：挑选字段 -> 日期转 ISO。
	 * 安全点：最小字段暴露原则。
	 * 常见坑：把 passwordHash 或内部字段直接返回给前端。
	 */
	private toAuthUser(user: User): AuthUser {
		return {
			id: user.id,
			email: user.email,
			name: user.name,
			role: user.role,
			createdAt: user.createdAt.toISOString(),
			updatedAt: user.updatedAt.toISOString(),
		};
	}

	/**
	 * 目标：生成可读、可定位的 Redis 会话 key。
	 * 输入：userId + jti。
	 * 关键步骤：按固定模板拼接字符串。
	 * 安全点：key 中不放敏感明文信息。
	 * 常见坑：key 命名无语义，线上排查困难。
	 */
	private refreshTokenKey(userId: number, jti: string) {
		return `refresh:${userId}:${jti}`;
	}
}
