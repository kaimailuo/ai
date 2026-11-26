import { TODO_PRIORITIES } from "@fullstack/shared";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsDateString, IsEnum, IsOptional, IsString, MaxLength, MinLength } from "class-validator";

import type { TodoPriority } from "@fullstack/shared";

/**
 * 目标：定义“创建任务”请求体契约。
 * 输入：title、description、priority、dueAt。
 * 关键步骤：通过装饰器约束字段类型与边界。
 * 安全点：请求边界明确，可防止异常数据直接入库。
 * 常见坑：把 DTO 当成纯类型，不加运行时校验规则。
 */
export class CreateTodoDto {
	/**
	 * 目标：任务标题（必填）。
	 * 输入：字符串。
	 * 关键步骤：类型 + 长度校验。
	 * 安全点：限制标题长度避免超长字符串影响页面和存储。
	 * 常见坑：允许空标题导致后续列表可读性极差。
	 */
	@ApiProperty({ example: "实现用户资料页" })
	@IsString()
	@MinLength(2)
	@MaxLength(80)
	title!: string;

	/**
	 * 目标：任务描述（可选）。
	 * 输入：字符串或不传。
	 * 关键步骤：可选判断 + 长度上限。
	 * 安全点：限制最大长度避免大文本滥用。
	 * 常见坑：描述无限制，导致数据库膨胀与接口响应变慢。
	 */
	@ApiPropertyOptional({ example: "支持头像上传和资料更新" })
	@IsOptional()
	@IsString()
	@MaxLength(500)
	description?: string;

	/**
	 * 目标：优先级（可选）。
	 * 输入：LOW/MEDIUM/HIGH。
	 * 关键步骤：枚举校验。
	 * 安全点：拒绝非法优先级，保证后续排序逻辑稳定。
	 * 常见坑：使用自由字符串，导致拼写错误数据（如 HGIH）进入数据库。
	 */
	@ApiPropertyOptional({ enum: TODO_PRIORITIES, example: "HIGH" })
	@IsOptional()
	@IsEnum(TODO_PRIORITIES)
	priority?: TodoPriority;

	/**
	 * 目标：截止时间（可选）。
	 * 输入：ISO 日期字符串。
	 * 关键步骤：@IsDateString 校验。
	 * 安全点：避免非法时间字符串导致服务层转换异常。
	 * 常见坑：前端传本地格式字符串，后端解析行为不一致。
	 */
	@ApiPropertyOptional({ example: "2026-04-30T10:00:00.000Z" })
	@IsOptional()
	@IsDateString()
	dueAt?: string;
}
