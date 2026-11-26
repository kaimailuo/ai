import { Role } from '@prisma/client';

// Access Token 负载结构：后续 Guard/权限判断依赖这里的字段。
export type JwtAccessPayload = {
  sub: number;
  email: string;
  role: Role;
};
