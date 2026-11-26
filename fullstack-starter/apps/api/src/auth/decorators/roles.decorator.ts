import { Role } from '@prisma/client';
import { SetMetadata } from '@nestjs/common';

// 元数据 key：用于在路由上标记“允许哪些角色访问”。
export const ROLES_KEY = 'roles';

// Roles 装饰器：给控制器或路由方法附加角色要求。
// 例如：@Roles(Role.ADMIN)
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);
