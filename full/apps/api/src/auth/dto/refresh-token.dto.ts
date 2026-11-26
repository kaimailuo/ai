import { ApiProperty } from "@nestjs/swagger";
import { IsString, MinLength } from "class-validator";

/**
 * 目标：定义 refresh 接口请求体结构。
 * 输入：refreshToken 字符串。
 * 关键步骤：类型校验 + 基础长度校验。
 * 安全点：先挡住明显异常输入，再进入 service 做验签与轮转。
 * 常见坑：不做基础校验，导致大量无效请求压到验签逻辑。
 */
export class RefreshTokenDto {
	/**
	 * 目标：承载客户端提交的 refresh token。
	 * 输入：JWT 字符串。
	 * 关键步骤：要求字符串类型且满足最小长度。
	 * 安全点：长度阈值可过滤部分明显非 JWT 输入。
	 * 常见坑：把 MinLength 当成安全校验替代，忽略服务层 verify。
	 */
	@ApiProperty()
	@IsString()
	@MinLength(20)
	refreshToken!: string;
}
