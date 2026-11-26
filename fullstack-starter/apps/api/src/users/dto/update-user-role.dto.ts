import { Role } from '@prisma/client';
import { IsEnum } from 'class-validator';

// 管理员修改用户角色的 DTO。
// 这里先只允许切换到 schema 中定义的合法角色。
export class UpdateUserRoleDto {
  @IsEnum(Role)
  role!: Role;
}
