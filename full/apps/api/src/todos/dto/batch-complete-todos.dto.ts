import { ApiProperty } from "@nestjs/swagger";
import { ArrayMaxSize, ArrayNotEmpty, ArrayUnique, IsArray, IsInt, Min } from "class-validator";

/**
 * 目标：定义“批量完成任务”请求体契约。
 * 输入：ids（要批量标记为完成的任务 id 列表）。
 * 关键步骤：数组结构校验 + 元素类型校验 + 大小约束 + 去重约束。
 * 安全点：限制单次批量规模，避免一次请求更新过多记录。
 * 常见坑：不限制 ids 长度，导致批量更新请求过大、数据库压力骤增。
 */
export class BatchCompleteTodosDto {
	/**
	 * 目标：承载需要批量完成的任务 id 列表。
	 * 输入：正整数数组。
	 * 关键步骤：要求非空、唯一、每项为整数且 >= 1。
	 * 安全点：`ArrayUnique` 防止重复 id 造成“请求数量”统计失真。
	 * 常见坑：传入空数组或重复 id，导致后续统计口径不清晰。
	 */
	@ApiProperty({
		type: [Number],
		example: [101, 102, 108],
		description: "需要批量标记完成的任务 id 列表（1~100 条）",
	})
	@IsArray()
	@ArrayNotEmpty()
	@ArrayMaxSize(100)
	@ArrayUnique()
	@IsInt({ each: true })
	@Min(1, { each: true })
	ids!: number[];
}
