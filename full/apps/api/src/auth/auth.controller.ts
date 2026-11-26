import { type AuthSessionResponse, type AuthTokens, type AuthUser } from "@fullstack/shared";
import { Body, Controller, Get, HttpCode, HttpStatus, Post, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from "@nestjs/swagger";

import { AuthService } from "./auth.service";
import type { RequestUser } from "./auth.types";
import { CurrentUser } from "./decorators/current-user.decorator";
import { Roles } from "./decorators/roles.decorator";
import { LoginDto } from "./dto/login.dto";
import { RefreshTokenDto } from "./dto/refresh-token.dto";
import { RegisterDto } from "./dto/register.dto";
import { JwtAuthGuard } from "./guards/jwt-auth.guard";
import { RolesGuard } from "./guards/roles.guard";

@ApiTags("Auth")
@Controller("auth")
export class AuthController {
	/**
	 * 目标：作为 Auth 领域的 HTTP 入口层。
	 * 输入：来自客户端的 body/query/header（由装饰器提取）。
	 * 关键步骤：参数接收 -> 守卫校验 -> 调用 service。
	 * 安全点：控制器不承载核心安全逻辑，真正安全规则在 service + guard。
	 * 常见坑：在控制器写过多业务，导致复用困难、测试困难。
	 */
	constructor(private readonly authService: AuthService) {}

	/**
	 * 目标：完成用户注册并返回会话。
	 * 输入：RegisterDto（email/name/password）。
	 * 关键步骤：参数校验通过后转发给 AuthService.register。
	 * 安全点：密码哈希、唯一性检查在 service 层统一处理。
	 * 常见坑：在控制器重复实现业务校验，造成逻辑分散。
	 */
	@Post("register")
	@ApiOperation({ summary: "用户注册" })
	@ApiOkResponse({ description: "返回用户信息和 tokens" })
	register(@Body() dto: RegisterDto): Promise<AuthSessionResponse> {
		// 控制器保持“薄”，只负责转发，不在这里写注册业务细节。
		return this.authService.register(dto);
	}

	/**
	 * 目标：验证账号密码并签发会话。
	 * 输入：LoginDto（email/password）。
	 * 关键步骤：参数校验 -> AuthService.login。
	 * 安全点：统一错误文案、密码比对策略都在 service 内实现。
	 * 常见坑：控制器直接返回数据库实体，泄漏内部字段。
	 */
	@Post("login")
	@HttpCode(HttpStatus.OK)
	@ApiOperation({ summary: "用户登录" })
	@ApiOkResponse({ description: "返回用户信息和 tokens" })
	login(@Body() dto: LoginDto): Promise<AuthSessionResponse> {
		return this.authService.login(dto);
	}

	/**
	 * 目标：使用 refresh token 续签 access token。
	 * 输入：RefreshTokenDto（refreshToken）。
	 * 关键步骤：参数校验 -> AuthService.refresh。
	 * 安全点：轮转、重放防护、Redis 会话校验都在 service 执行。
	 * 常见坑：把 refresh 逻辑写在前端，后端只做“形式验签”。
	 */
	@Post("refresh")
	@HttpCode(HttpStatus.OK)
	@ApiOperation({ summary: "刷新 access token" })
	refresh(@Body() dto: RefreshTokenDto): Promise<AuthTokens> {
		return this.authService.refresh(dto);
	}

	/**
	 * 目标：主动注销当前登录会话。
	 * 输入：request.user + RefreshTokenDto。
	 * 关键步骤：JwtAuthGuard 先鉴权 -> service 校验归属并删除 Redis 会话。
	 * 安全点：必须确认 refresh token 属于当前用户。
	 * 常见坑：只删前端 token，不做后端会话失效。
	 */
	@Post("logout")
	@UseGuards(JwtAuthGuard)
	@ApiBearerAuth()
	@HttpCode(HttpStatus.OK)
	@ApiOperation({ summary: "退出登录并失效 refresh token" })
	logout(
		@CurrentUser() user: RequestUser,
		@Body() dto: RefreshTokenDto,
	): Promise<{ success: true }> {
		// user 来自 access token 上下文，dto 来自请求体，service 会做一致性校验。
		return this.authService.logout(user, dto);
	}

	/**
	 * 目标：获取当前用户最新资料。
	 * 输入：request.user.id。
	 * 关键步骤：JwtAuthGuard 鉴权 -> service 回源数据库查询。
	 * 安全点：不直接使用 JWT 快照中的资料字段。
	 * 常见坑：前端只依赖本地缓存 user，导致角色变更后不一致。
	 */
	@Get("me")
	@UseGuards(JwtAuthGuard)
	@ApiBearerAuth()
	@ApiOperation({ summary: "获取当前用户信息" })
	me(@CurrentUser() user: RequestUser): Promise<AuthUser> {
		return this.authService.getProfile(user.id);
	}

	/**
	 * 目标：演示 RBAC 的管理员路由保护。
	 * 输入：当前登录用户（guard 自动注入）。
	 * 关键步骤：JwtAuthGuard -> RolesGuard -> 进入处理函数。
	 * 安全点：角色判断在守卫层，业务函数只处理成功分支。
	 * 常见坑：在业务函数内部 if(role) 手动判断，重复且容易漏。
	 */
	@Get("admin-check")
	@UseGuards(JwtAuthGuard, RolesGuard)
	@Roles("ADMIN")
	@ApiBearerAuth()
	@ApiOperation({ summary: "管理员鉴权示例" })
	adminCheck() {
		// 走到这里就说明认证与授权都已通过。
		return { ok: true, message: "admin access granted" };
	}
}
