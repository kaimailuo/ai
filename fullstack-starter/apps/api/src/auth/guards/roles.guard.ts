import { Role } from '@prisma/client';
import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AuthUser } from '../types/auth-user.type';
import { ROLES_KEY } from '../decorators/roles.decorator';

// RolesGuard：在 JWT 鉴权通过后，再检查当前用户角色是否满足要求。
@Injectable()
export class RolesGuard implements CanActivate {
  // Reflector 用于读取 @Roles(...) 写入到路由上的元数据。
  private readonly reflector = new Reflector();

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<Role[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    // 没有配置角色要求时，默认放行。
    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest<{ user?: AuthUser }>();
    const user = request.user;

    // 理论上 RolesGuard 会和 JwtAuthGuard 配合使用；
    // 如果 user 不存在，说明前置鉴权链路不完整。
    if (!user) {
      throw new ForbiddenException('User context missing');
    }

    if (!requiredRoles.includes(user.role)) {
      throw new ForbiddenException('Insufficient role');
    }

    return true;
  }
}
