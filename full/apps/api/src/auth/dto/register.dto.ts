import { ApiProperty } from "@nestjs/swagger";
import { IsEmail, IsString, MaxLength, MinLength } from "class-validator";

/**
 * 目标：定义注册接口入参结构。
 * 输入：email、name、password。
 * 关键步骤：使用装饰器完成字段格式与长度校验。
 * 安全点：把“无效输入”挡在控制器之前。
 * 常见坑：注册字段不加边界限制，后续数据库和前端展示都容易出问题。
 */
export class RegisterDto {
	/**
	 * 目标：定义注册邮箱。
	 * 输入：邮箱字符串。
	 * 关键步骤：@IsEmail 保证基础格式正确。
	 * 安全点：避免把明显无效数据送入业务层。
	 * 常见坑：允许空字符串或任意文本，增加 service 层分支复杂度。
	 */
	@ApiProperty({ example: "dev@example.com" })
	@IsEmail()
	email!: string;

	/**
	 * 目标：定义用户昵称。
	 * 输入：普通文本。
	 * 关键步骤：限制最短和最长长度。
	 * 安全点：防止极短无意义昵称与超长昵称影响存储和显示。
	 * 常见坑：不限制长度导致列表页样式被撑爆。
	 */
	@ApiProperty({ example: "Kai Mailuo" })
	@IsString()
	@MinLength(2)
	@MaxLength(32)
	name!: string;

	/**
	 * 目标：定义注册密码。
	 * 输入：明文密码字符串（仅请求中短暂存在）。
	 * 关键步骤：字符串和长度校验。
	 * 安全点：实际入库时在 service 层哈希，不会明文存储。
	 * 常见坑：把 DTO 校验当成最终安全手段，忽略 service 层哈希。
	 */
	@ApiProperty({ minLength: 8, example: "MySecurePwd@123" })
	@IsString()
	@MinLength(8)
	@MaxLength(64)
	password!: string;
}
