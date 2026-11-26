import { TODO_PRIORITIES, TODO_STATUS } from "@fullstack/shared";
import { ApiPropertyOptional } from "@nestjs/swagger";
import { Transform } from "class-transformer";
import { IsEnum, IsInt, IsOptional, IsString, Max, Min } from "class-validator";

import type { TodoPriority, TodoStatus } from "@fullstack/shared";

/**
 * 目标：规范化任务列表查询参数。
 * 输入：page/pageSize/status/priority/keyword（来自 query string）。
 * 关键步骤：类型转换 + 枚举校验 + 默认值填充。
 * 安全点：限制 pageSize 上限，防止一次拉取过大数据。
 * 常见坑：query 参数全是字符串，不做转换会导致 service 判断错误。
 */
export class QueryTodosDto {
	/**
	 * 目标：定义页码。
	 * 输入：正整数。
	 * 关键步骤：整数校验 + 最小值 1。
	 * 安全点：避免负数/0 页码带来的异常分页行为。
	 * 常见坑：页码从 0 开始与后端实现不一致。
	 */
	@ApiPropertyOptional({ default: 1 })
	@IsOptional()
	@IsInt()
	@Min(1)
	page?: number = 1;

	/**
	 * 目标：定义每页数量。
	 * 输入：1~50 的整数。
	 * 关键步骤：整数校验 + 上下限约束。
	 * 安全点：防止大 pageSize 造成慢查询。
	 * 常见坑：不设上限，单请求把数据库打满。
	 */
	@ApiPropertyOptional({ default: 10, maximum: 50 })
	@IsOptional()
	@IsInt()
	@Min(1)
	@Max(50)
	pageSize?: number = 10;

	/**
	 * 目标：定义任务状态筛选。
	 * 输入：ALL/TODO/DONE（大小写不敏感）。
	 * 关键步骤：Transform 统一转大写 -> 枚举校验。
	 * 安全点：避免传入无效状态字符串。
	 * 常见坑：前端传 done，后端只认 DONE。
	 */
	@ApiPropertyOptional({ enum: TODO_STATUS, default: "ALL" })
	@IsOptional()
	@Transform(({ value }) => (typeof value === "string" ? value.toUpperCase() : value))
	@IsEnum(TODO_STATUS)
	status?: TodoStatus = "ALL";

	/**
	 * 目标：定义优先级筛选。
	 * 输入：LOW/MEDIUM/HIGH（大小写不敏感）。
	 * 关键步骤：Transform 统一大小写 -> 枚举校验。
	 * 安全点：避免 service 层处理非法优先级。
	 * 常见坑：后端不做校验，数据库出现拼写错误值。
	 */
	@ApiPropertyOptional({ enum: TODO_PRIORITIES })
	@IsOptional()
	@Transform(({ value }) => (typeof value === "string" ? value.toUpperCase() : value))
	@IsEnum(TODO_PRIORITIES)
	priority?: TodoPriority;

	/**
	 * 目标：定义关键字搜索词。
	 * 输入：任意文本（可选）。
	 * 关键步骤：字符串校验。
	 * 安全点：空字符串会在 service 层按“无关键字”处理。
	 * 常见坑：把对象或数组误传为 keyword。
	 */
	@ApiPropertyOptional({ example: "支付" })
	@IsOptional()
	@IsString()
	keyword?: string;
}
