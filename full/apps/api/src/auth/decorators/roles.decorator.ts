import { SetMetadata } from "@nestjs/common";

import type { AppRole } from "@fullstack/shared";

export const ROLES_KEY = "roles";

/**
 * Roles 装饰器不会直接做权限判断。
 * 它只是在路由上写入元数据，真正判断由 RolesGuard 完成。
 *
 * 这种“声明 + 守卫”的分离方式，能让权限代码更清晰、更可复用。
 */
export const Roles = (...roles: AppRole[]) => SetMetadata(ROLES_KEY, roles);
