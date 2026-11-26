import { TODO_PRIORITIES } from "@fullstack/shared";
import { ApiPropertyOptional } from "@nestjs/swagger";
import {
	IsBoolean,
	IsDateString,
	IsEnum,
	IsOptional,
	IsString,
	MaxLength,
	MinLength,
} from "class-validator";

import type { TodoPriority } from "@fullstack/shared";

/**
 * 目标：定义“更新任务(PATCH)”的可选字段集合。
 * 输入：title/description/priority/dueAt/completed（全部可选）。
 * 关键步骤：仅校验客户端提交字段，不提交的字段不参与更新。
 * 安全点：限制字段类型，避免出现脏值破坏任务状态。
 * 常见坑：把 PATCH DTO 写成必填字段，导致局部更新困难。
 */
export class UpdateTodoDto {
	/**
	 * 目标：更新标题（可选）。
	 * 输入：字符串。
	 * 关键步骤：可选 + 长度范围校验。
	 * 安全点：避免超长标题污染数据。
	 * 常见坑：更新接口不复用创建时长度规则，导致数据标准不一致。
	 */
	@ApiPropertyOptional({ example: "修复支付回调幂等" })
	@IsOptional()
	@IsString()
	@MinLength(2)
	@MaxLength(80)
	title?: string;

	/**
	 * 目标：更新描述（可选）。
	 * 输入：字符串。
	 * 关键步骤：可选 + 最大长度约束。
	 * 安全点：描述长度可控，防止超大文本。
	 * 常见坑：描述无限制，导致列表和详情页性能下降。
	 */
	@ApiPropertyOptional({ example: "新增幂等键与重复请求拦截" })
	@IsOptional()
	@IsString()
	@MaxLength(500)
	description?: string;

	/**
	 * 目标：更新优先级（可选）。
	 * 输入：LOW/MEDIUM/HIGH。
	 * 关键步骤：枚举值校验。
	 * 安全点：确保排序逻辑只面对合法值。
	 * 常见坑：大小写或拼写不一致导致脏数据。
	 */
	@ApiPropertyOptional({ enum: TODO_PRIORITIES, example: "MEDIUM" })
	@IsOptional()
	@IsEnum(TODO_PRIORITIES)
	priority?: TodoPriority;

	/**
	 * 目标：更新/清空截止时间（可选）。
	 * 输入：ISO 字符串或 null。
	 * 关键步骤：DTO 允许 null；service 中做三态处理。
	 * 安全点：格式不合法会被 DTO 拦截。
	 * 常见坑：把 null 当成字符串 "null" 传输。
	 */
	@ApiPropertyOptional({ example: "2026-05-01T18:00:00.000Z", nullable: true })
	@IsOptional()
	@IsDateString()
	dueAt?: string | null;

	/**
	 * 目标：切换完成状态（可选）。
	 * 输入：布尔值。
	 * 关键步骤：@IsBoolean 确保状态字段语义清晰。
	 * 安全点：避免把 "true" / 1 等模糊值写入状态字段。
	 * 常见坑：前后端对状态类型理解不一致。
	 */
	@ApiPropertyOptional({ example: true })
	@IsOptional()
	@IsBoolean()
	completed?: boolean;
}
