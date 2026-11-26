import { randomUUID, createHash } from 'node:crypto';
import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Prisma, Role, User } from '@prisma/client';
import { compare, hash } from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { JwtAccessPayload } from './types/jwt-access-payload.type';
import { JwtRefreshPayload } from './types/jwt-refresh-payload.type';
// 对外返回的用户结构：显式去掉 passwordHash。
type SafeUser = {
  id: number;
  name: string;
  email: string;
  role: Role;
  createdAt: Date;
  updatedAt: Date;
};
// 登录设备的附加信息：帮助我们在服务端记录会话来源。
type ClientMeta = {
  userAgent: string | null;
  ip: string | null;
};
// 先用固定秒数保证类型稳定，后续引入 ConfigModule 再配置化。
const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
const REFRESH_TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60;
@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}
  // 注册：校验邮箱唯一 -> 哈希密码 -> 创建用户 -> 建立登录会话 -> 发 token。
  async register(dto: RegisterDto, meta: ClientMeta) {
    const exists = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });
    if (exists) {
      throw new ConflictException('Email already exists');
    }
    const passwordHash = await hash(dto.password, 12);
    try {
      const created = await this.prisma.user.create({
        data: {
          name: dto.name,
          email: dto.email,
          passwordHash,
        },
      });
      const user = this.toSafeUser(created);
      const tokens = await this.createSessionAndTokens(user, meta);
      return {
        ...tokens,
        user,
      };
    } catch (error: unknown) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('Email already exists');
      }
      throw error;
    }
  }
  // 登录：校验邮箱与密码 -> 建立新会话 -> 发 token。
  async login(dto: LoginDto, meta: ClientMeta) {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });
    if (!user || !user.passwordHash) {
      throw new UnauthorizedException('Invalid email or password');
    }
    const ok = await compare(dto.password, user.passwordHash);
    if (!ok) {
      throw new UnauthorizedException('Invalid email or password');
    }
    const safeUser = this.toSafeUser(user);
    const tokens = await this.createSessionAndTokens(safeUser, meta);
    return {
      ...tokens,
      user: safeUser,
    };
  }
  // 刷新 token：
  // 1) 验签 refresh token
  // 2) 找到服务端会话
  // 3) 对比 token hash
  // 4) 轮换 refresh token
  // 5) 签发新的 access token
  async refresh(refreshToken: string, meta: ClientMeta) {
    const payload = await this.verifyRefreshToken(refreshToken);
    const session = await this.prisma.refreshSession.findUnique({
      where: { sid: payload.sid },
      include: { user: true },
    });
    if (!session) {
      throw new UnauthorizedException('Refresh session not found');
    }
    if (session.revokedAt) {
      throw new UnauthorizedException('Refresh session revoked');
    }
    if (session.expiresAt.getTime() <= Date.now()) {
      throw new UnauthorizedException('Refresh session expired');
    }
    if (session.userId !== payload.sub) {
      throw new UnauthorizedException('Refresh session invalid');
    }
    // 对比服务端保存的 hash，避免明文 token 落库。
    const incomingHash = this.hashToken(refreshToken);
    if (incomingHash !== session.refreshTokenHash) {
      throw new UnauthorizedException('Refresh token invalid');
    }
    const user = this.toSafeUser(session.user);
    // 先签发新的 refresh token，再更新会话，完成“轮换”。
    const nextRefreshToken = await this.signRefreshToken({
      sub: user.id,
      sid: session.sid,
      role: user.role,
      type: 'refresh',
    });
    await this.prisma.refreshSession.update({
      where: { sid: session.sid },
      data: {
        refreshTokenHash: this.hashToken(nextRefreshToken),
        expiresAt: this.buildRefreshExpiresAt(),
        // 刷新时顺便更新客户端信息，便于后续设备页展示最近状态。
        userAgent: meta.userAgent,
        ip: meta.ip,
      },
    });
    const accessToken = await this.signAccessToken(user);
    return {
      accessToken,
      refreshToken: nextRefreshToken,
      user,
    };
  }
  // 登出：撤销当前 refresh session。
  // 做成幂等接口：即使 token 无效，也返回 success，避免给攻击者过多信息。
  async logout(refreshToken: string) {
    try {
      const payload = await this.verifyRefreshToken(refreshToken);
      await this.prisma.refreshSession.updateMany({
        where: {
          sid: payload.sid,
          revokedAt: null,
        },
        data: {
          revokedAt: new Date(),
        },
      });
    } catch {
      // 幂等设计：忽略错误，统一返回 success。
    }
    return { success: true };
  }
  // 获取当前用户信息。
  async me(userId: number) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    });
    if (!user) {
      throw new UnauthorizedException('User not found');
    }
    return this.toSafeUser(user);
  }
  // 建立新会话并签发 access/refresh token。
  private async createSessionAndTokens(user: SafeUser, meta: ClientMeta) {
    const sid = randomUUID();
    const refreshPayload: JwtRefreshPayload = {
      sub: user.id,
      sid,
      role: user.role,
      type: 'refresh',
    };
    const refreshToken = await this.signRefreshToken(refreshPayload);
    await this.prisma.refreshSession.create({
      data: {
        sid,
        userId: user.id,
        refreshTokenHash: this.hashToken(refreshToken),
        userAgent: meta.userAgent,
        ip: meta.ip,
        expiresAt: this.buildRefreshExpiresAt(),
      },
    });
    const accessToken = await this.signAccessToken(user);
    return {
      accessToken,
      refreshToken,
    };
  }
  // 签发 access token：给业务接口鉴权使用。
  private async signAccessToken(user: SafeUser): Promise<string> {
    const payload: JwtAccessPayload = {
      sub: user.id,
      email: user.email,
      role: user.role,
    };
    return this.jwtService.signAsync(payload, {
      secret: process.env.JWT_ACCESS_SECRET ?? 'dev_access_secret_change_me',
      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
    });
  }
  // 签发 refresh token：给刷新会话使用。
  private async signRefreshToken(payload: JwtRefreshPayload): Promise<string> {
    return this.jwtService.signAsync(payload, {
      secret: process.env.JWT_REFRESH_SECRET ?? 'dev_refresh_secret_change_me',
      expiresIn: REFRESH_TOKEN_TTL_SECONDS,
    });
  }
  // 校验 refresh token 并返回 payload。
  private async verifyRefreshToken(
    refreshToken: string,
  ): Promise<JwtRefreshPayload> {
    try {
      return await this.jwtService.verifyAsync<JwtRefreshPayload>(
        refreshToken,
        {
          secret:
            process.env.JWT_REFRESH_SECRET ?? 'dev_refresh_secret_change_me',
        },
      );
    } catch {
      throw new UnauthorizedException('Refresh token invalid');
    }
  }
  // 对 refresh token 做 hash，避免明文落库。
  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }
  // 计算 refresh session 的过期时间。
  private buildRefreshExpiresAt(): Date {
    return new Date(Date.now() + REFRESH_TOKEN_TTL_SECONDS * 1000);
  }
  // 去除敏感字段，避免把 passwordHash 返回给前端。
  private toSafeUser(user: User): SafeUser {
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };
  }
}
