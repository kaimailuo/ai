import { CanActivate, ExecutionContext, Injectable } from "@nestjs/common";
import { Reflector } from "@nestjs/core";

import type { AppRole } from "@fullstack/shared";

import type { RequestUser } from "../auth.types";
import { ROLES_KEY } from "../decorators/roles.decorator";

@Injectable()
export class RolesGuard implements CanActivate {
	constructor(private readonly reflector: Reflector) {}

	/**
	 * RolesGuard 的核心思路：
	 * - 先读取 @Roles() 声明的目标角色。
	 * - 再从 request.user 中拿当前用户角色。
	 * - 最后判断当前角色是否在允许列表中。
	 */
	canActivate(context: ExecutionContext): boolean {
		// 同时读取方法和类上的元数据，方法声明优先级更高。
		const requiredRoles = this.reflector.getAllAndOverride<AppRole[]>(ROLES_KEY, [
			context.getHandler(),
			context.getClass(),
		]);

		// 若没有声明角色要求，说明该路由只要求登录，不要求特定角色。
		if (!requiredRoles || requiredRoles.length === 0) {
			return true;
		}

		// user 由 JwtAuthGuard 注入，请确保 RolesGuard 放在 JwtAuthGuard 后面执行。
		const request = context.switchToHttp().getRequest<{ user?: RequestUser }>();
		if (!request.user) {
			// 没拿到 user 时，直接拒绝访问，防止未登录绕过权限控制。
			return false;
		}

		// 只有命中目标角色才放行，这就是最基础 RBAC 的判断点。
		return requiredRoles.includes(request.user.role);
	}
}
