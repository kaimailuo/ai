import { Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { AuthService } from './auth.service';
import { CurrentUser } from './decorators/current-user.decorator';
import { LoginDto } from './dto/login.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import { RegisterDto } from './dto/register.dto';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import type { AuthUser } from './types/auth-user.type';
// 认证控制器：注册、登录、刷新 token、登出、获取当前登录用户。
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}
  @Post('register')
  register(@Body() dto: RegisterDto, @Req() req: Request) {
    return this.authService.register(dto, this.extractClientMeta(req));
  }
  @Post('login')
  login(@Body() dto: LoginDto, @Req() req: Request) {
    return this.authService.login(dto, this.extractClientMeta(req));
  }
  // 使用 refresh token 换取新的 access token + refresh token。
  @Post('refresh')
  refresh(@Body() dto: RefreshTokenDto, @Req() req: Request) {
    return this.authService.refresh(
      dto.refreshToken,
      this.extractClientMeta(req),
    );
  }
  // 登出：服务端撤销当前 refresh session。
  @Post('logout')
  logout(@Body() dto: RefreshTokenDto) {
    return this.authService.logout(dto.refreshToken);
  }
  // 受保护接口：只有带有效 access token 才能访问。
  @UseGuards(JwtAuthGuard)
  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return this.authService.me(user.userId);
  }
  // 提取客户端元信息：便于后续审计、设备管理、风控。
  private extractClientMeta(req: Request) {
    const userAgent = req.headers['user-agent']?.slice(0, 255) ?? null;
    const ip = (req.ip || req.socket.remoteAddress || '').slice(0, 64) || null;
    return {
      userAgent,
      ip,
    };
  }
}
