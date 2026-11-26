import { Injectable } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";

/**
 * JwtAuthGuard 负责“是否已登录”的校验。
 *
 * 它会触发 JwtStrategy：
 * - token 合法 -> request.user 注入成功，允许继续。
 * - token 非法/过期 -> 直接返回 401。
 */
@Injectable()
export class JwtAuthGuard extends AuthGuard("jwt") {}
