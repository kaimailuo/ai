import { ApiProperty } from "@nestjs/swagger";
import { IsEmail, IsString, MaxLength, MinLength } from "class-validator";

/**
 * 目标：定义登录接口允许接收的输入结构。
 * 输入：email、password。
 * 关键步骤：通过 class-validator 在进入控制器前完成运行时校验。
 * 安全点：限制密码长度，拦截明显异常输入。
 * 常见坑：只写 TypeScript 类型不写校验装饰器，运行时无法拦截脏数据。
 */
export class LoginDto {
	/**
	 * 目标：提供可识别账号字段。
	 * 输入：字符串邮箱。
	 * 关键步骤：@IsEmail 校验格式。
	 * 安全点：减少无效请求进入业务层。
	 * 常见坑：允许任意字符串，导致 service 层充斥格式判断。
	 */
	@ApiProperty({ example: "dev@example.com" })
	@IsEmail()
	email!: string;

	/**
	 * 目标：提供密码字段用于身份校验。
	 * 输入：字符串密码。
	 * 关键步骤：字符串校验 + 长度上下限约束。
	 * 安全点：上限可防止极端长输入拖慢系统。
	 * 常见坑：不限制长度，容易出现日志污染或异常压力。
	 */
	@ApiProperty({ minLength: 8, example: "MySecurePwd@123" })
	@IsString()
	@MinLength(8)
	@MaxLength(64)
	password!: string;
}
