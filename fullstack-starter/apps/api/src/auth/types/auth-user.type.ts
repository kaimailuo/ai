import { Role } from '@prisma/client';

// 鉴权成功后挂到 request.user 的结构。
export type AuthUser = {
  userId: number;
  email: string;
  role: Role;
};
