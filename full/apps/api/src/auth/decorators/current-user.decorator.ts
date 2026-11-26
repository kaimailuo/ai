import { ExecutionContext, createParamDecorator } from "@nestjs/common";

import type { RequestUser } from "../auth.types";

/**
 * CurrentUser 装饰器作用：
 * - 把 request.user 的读取逻辑集中到一个地方。
 * - 控制器方法里不再出现 request 对象，签名更干净。
 */
export const CurrentUser = createParamDecorator(
	(_data: unknown, context: ExecutionContext): RequestUser => {
		// 切到 HTTP 上下文后读取 request。
		const request = context.switchToHttp().getRequest<{ user: RequestUser }>();
		// user 是 JwtStrategy.validate 返回并由 AuthGuard 注入的对象。
		return request.user;
	},
);
