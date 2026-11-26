import { Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

// JWT 守卫：复用 Passport 的 jwt 策略。
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {}
