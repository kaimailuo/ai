import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { PassportStrategy } from "@nestjs/passport";
import { ExtractJwt, Strategy } from "passport-jwt";

import type { JwtAccessPayload, RequestUser } from "../auth.types";

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
	/**
	 * 策略构造函数只负责定义“如何提取 token、如何验签”。
	 *
	 * fromAuthHeaderAsBearerToken 对应请求头：
	 * Authorization: Bearer <token>
	 */
	constructor(configService: ConfigService) {
		super({
			// 约定只从 Bearer 头拿 token，减少多种来源导致的歧义。
			jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
			// 这里使用 access secret，refresh token 不能通过该策略。
			secretOrKey: configService.getOrThrow<string>("JWT_ACCESS_SECRET"),
			ignoreExpiration: false,
		});
	}

	/**
	 * validate 的返回值会挂载到 request.user。
	 *
	 * 为什么只返回 id/email/role？
	 * - 这是后续业务最常用的最小上下文。
	 * - 字段越少，越不容易把无关数据传来传去。
	 */
	validate(payload: JwtAccessPayload): RequestUser {
		return {
			id: payload.sub,
			email: payload.email,
			role: payload.role,
		};
	}
}
