import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { AuthUser } from './types/auth-user.type';
import { JwtAccessPayload } from './types/jwt-access-payload.type';

// JWT 策略：负责“解 token + 验签 + 注入 request.user”。
@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor() {
    super({
      // 约定从 Authorization: Bearer <token> 读取。
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      // 未配置时给开发默认值；生产必须使用安全密钥。
      secretOrKey:
        process.env.JWT_ACCESS_SECRET ?? 'dev_access_secret_change_me',
    });
  }
  // validate 的返回值会作为 request.user。
  validate(payload: JwtAccessPayload): AuthUser {
    return {
      userId: payload.sub,
      email: payload.email,
      role: payload.role,
    };
  }
}
