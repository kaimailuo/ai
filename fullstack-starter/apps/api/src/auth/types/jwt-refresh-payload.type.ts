import { Role } from '@prisma/client';
// Refresh Token 负载结构：
// - sub: 用户 ID
// - sid: 会话 ID
// - role: 当前角色（便于后续扩展）
// - type: 明确标识这是 refresh token
export type JwtRefreshPayload = {
  sub: number;
  sid: string;
  role: Role;
  type: 'refresh';
};
