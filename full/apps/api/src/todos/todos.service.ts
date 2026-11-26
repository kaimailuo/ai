import {
	type BatchCompleteTodosResponse,
	type TodoItem,
	type TodoListResponse,
	type TodoStatsResponse,
	type TodoStatus,
} from "@fullstack/shared";
import { Injectable, NotFoundException } from "@nestjs/common";
import { type Prisma, type Todo } from "@prisma/client";

import { PrismaService } from "../prisma/prisma.service";
import type { BatchCompleteTodosDto } from "./dto/batch-complete-todos.dto";
import type { CreateTodoDto } from "./dto/create-todo.dto";
import type { QueryTodosDto } from "./dto/query-todos.dto";
import type { UpdateTodoDto } from "./dto/update-todo.dto";

@Injectable()
export class TodosService {
	constructor(private readonly prisma: PrismaService) {}

	/**
	 * 目标：创建一条属于当前用户的任务。
	 * 输入：userId（来自鉴权上下文）+ CreateTodoDto。
	 * 关键步骤：组装入库数据 -> 创建记录 -> 映射返回 DTO。
	 * 安全点：userId 只用服务端值，拒绝客户端自定义归属。
	 * 常见坑：让前端传 userId，导致越权创建。
	 */
	async create(userId: number, dto: CreateTodoDto): Promise<TodoItem> {
		// 1) 组装入库对象，明确每个字段来源。
		const todo = await this.prisma.todo.create({
			data: {
				title: dto.title,
				description: dto.description,
				priority: dto.priority,
				// dueAt 从字符串转 Date；未传则存 null。
				dueAt: dto.dueAt ? new Date(dto.dueAt) : null,
				// 归属由后端注入，保证数据隔离。
				userId,
			},
		});

		// 2) 统一映射输出，避免数据库实体直接泄露给 API。
		return this.toTodoItem(todo);
	}

	/**
	 * 目标：分页返回当前用户任务列表，并支持筛选。
	 * 输入：userId + QueryTodosDto。
	 * 关键步骤：构造 where -> 并行查询列表和总数 -> 返回分页结构。
	 * 安全点：where 第一层固定 userId，防止读取他人数据。
	 * 常见坑：只做前端筛选，不做后端 userId 限制。
	 */
	async findMany(userId: number, query: QueryTodosDto): Promise<TodoListResponse> {
		// 1) 处理分页默认值，保证接口在参数缺失时也能稳定返回。
		const page = query.page ?? 1;
		const pageSize = query.pageSize ?? 10;

		// 2) 动态拼接筛选条件。
		const where: Prisma.TodoWhereInput = {
			// 强制按当前用户隔离。
			userId,
			// 关键字筛选：标题或描述任一命中。
			...(query.keyword
				? {
						OR: [
							{ title: { contains: query.keyword } },
							{ description: { contains: query.keyword } },
						],
					}
				: {}),
			// 可选优先级筛选。
			...(query.priority ? { priority: query.priority } : {}),
			// 状态筛选由专门函数负责映射。
			...this.statusFilter(query.status),
		};

		// 3) 列表和总数并行执行，减少接口总耗时。
		const [items, total] = await Promise.all([
			this.prisma.todo.findMany({
				where,
				// 排序策略：未完成优先 -> 高优先级优先 -> 新任务优先。
				orderBy: [{ completed: "asc" }, { priority: "desc" }, { createdAt: "desc" }],
				// Prisma 标准分页：skip + take。
				skip: (page - 1) * pageSize,
				take: pageSize,
			}),
			this.prisma.todo.count({ where }),
		]);

		// 4) 返回统一分页结构。
		return {
			items: items.map((todo) => this.toTodoItem(todo)),
			total,
			page,
			pageSize,
		};
	}

	/**
	 * 目标：查询当前用户的一条任务详情。
	 * 输入：userId + todoId。
	 * 关键步骤：按 id + userId 联合查询 -> 找不到返回 404 -> 映射 DTO。
	 * 安全点：联合查询可天然限制为“只查当前用户数据”。
	 * 常见坑：先按 id 查，再单独判断归属，容易在错误处理上泄漏资源存在性。
	 */
	async findOne(userId: number, todoId: number): Promise<TodoItem> {
		// 1) 联合条件查询，数据库层面直接限制“当前用户 + 指定任务”。
		const todo = await this.prisma.todo.findFirst({
			where: {
				id: todoId,
				userId,
			},
		});

		// 2) 查不到统一返回 404，避免暴露“任务存在但不属于你”的信息。
		if (!todo) {
			throw new NotFoundException("任务不存在");
		}

		// 3) 映射成 API DTO，保持输出格式一致。
		return this.toTodoItem(todo);
	}

	/**
	 * 目标：批量把指定任务标记为“已完成”。
	 * 输入：userId + BatchCompleteTodosDto(ids[])。
	 * 关键步骤：去重 -> 所有权完整性校验 -> 批量更新未完成记录 -> 返回统计。
	 * 安全点：校验“请求中的每个 id 都属于当前用户”，防止批量越权修改。
	 * 常见坑：只按 id 做 updateMany，不校验归属，可能跨用户修改数据。
	 */
	async batchComplete(
		userId: number,
		dto: BatchCompleteTodosDto,
	): Promise<BatchCompleteTodosResponse> {
		// 1) 先去重，保证统计口径稳定（同一个 id 重复提交只算一次请求）。
		const uniqueIds = Array.from(new Set(dto.ids));

		// 2) 先检查“这些 id 中有多少条真正属于当前用户”。
		const ownedCount = await this.prisma.todo.count({
			where: {
				userId,
				id: { in: uniqueIds },
			},
		});

		// 3) 只要存在一条不属于当前用户（或不存在），就整体按 404 处理。
		if (ownedCount !== uniqueIds.length) {
			throw new NotFoundException("任务不存在");
		}

		// 4) 批量更新时仅改“当前未完成”的任务，已完成任务会自然跳过。
		const result = await this.prisma.todo.updateMany({
			where: {
				userId,
				id: { in: uniqueIds },
				completed: false,
			},
			data: {
				completed: true,
			},
		});

		// 5) 返回请求总数、实际更新数、以及“原本就已完成”的数量，便于前端提示。
		return {
			success: true,
			requestedCount: uniqueIds.length,
			updatedCount: result.count,
			alreadyCompletedCount: uniqueIds.length - result.count,
		};
	}

	/**
	 * 目标：按需更新任务字段（PATCH）。
	 * 输入：userId + todoId + UpdateTodoDto。
	 * 关键步骤：所有权校验 -> 三态字段更新 -> 映射输出。
	 * 安全点：任何写操作都先校验所有权。
	 * 常见坑：直接 update by id，导致跨用户越权修改。
	 */
	async update(userId: number, todoId: number, dto: UpdateTodoDto): Promise<TodoItem> {
		// 1) 先校验归属，未通过直接抛错。
		await this.ensureOwnership(userId, todoId);

		// 2) 执行部分更新。
		const todo = await this.prisma.todo.update({
			where: { id: todoId },
			data: {
				title: dto.title,
				description: dto.description,
				priority: dto.priority,
				completed: dto.completed,
				// dueAt 三态处理：
				// - undefined: 不修改
				// - null: 清空
				// - string: 更新为新日期
				dueAt:
					dto.dueAt === undefined ? undefined : dto.dueAt === null ? null : new Date(dto.dueAt),
			},
		});

		// 3) 映射为对外 DTO。
		return this.toTodoItem(todo);
	}

	/**
	 * 目标：删除当前用户的一条任务。
	 * 输入：userId + todoId。
	 * 关键步骤：所有权校验 -> 删除。
	 * 安全点：删除路径与更新路径保持同样权限校验策略。
	 * 常见坑：删除接口漏做所有权校验。
	 */
	async remove(userId: number, todoId: number): Promise<{ success: true }> {
		// 1) 统一复用所有权校验。
		await this.ensureOwnership(userId, todoId);

		// 2) 通过主键删除。
		await this.prisma.todo.delete({ where: { id: todoId } });

		return { success: true };
	}

	/**
	 * 目标：返回任务仪表盘统计。
	 * 输入：userId。
	 * 关键步骤：并行 count -> 组合结果。
	 * 安全点：统计口径固定在后端，避免多端口径不一致。
	 * 常见坑：前端拿全量列表后自行统计，成本高且不统一。
	 */
	async stats(userId: number): Promise<TodoStatsResponse> {
		// 1) overdue 判定依赖当前时间。
		const now = new Date();

		// 2) 并行统计：总数、已完成、已逾期。
		const [total, completed, overdue] = await Promise.all([
			this.prisma.todo.count({ where: { userId } }),
			this.prisma.todo.count({ where: { userId, completed: true } }),
			this.prisma.todo.count({
				where: {
					userId,
					completed: false,
					// overdue = 存在截止时间且早于 now，且未完成。
					dueAt: { not: null, lt: now },
				},
			}),
		]);

		// 3) 组装输出。
		return {
			total,
			completed,
			pending: total - completed,
			overdue,
		};
	}

	/**
	 * 目标：确认任务是否属于当前用户。
	 * 输入：userId + todoId。
	 * 关键步骤：按 id 查询归属 -> 比对 userId。
	 * 安全点：不存在和无权限都返回 404，减少资源枚举风险。
	 * 常见坑：返回 403 暴露“资源存在但你不能访问”的信息。
	 */
	private async ensureOwnership(userId: number, todoId: number) {
		// 1) 仅查询 userId 字段，查询开销最小。
		const todo = await this.prisma.todo.findUnique({
			where: { id: todoId },
			select: { userId: true },
		});

		// 2) 不存在或不属于当前用户，统一视为“任务不存在”。
		if (!todo || todo.userId !== userId) {
			throw new NotFoundException("任务不存在");
		}
	}

	/**
	 * 目标：将业务状态枚举映射为数据库条件。
	 * 输入：TodoStatus（ALL/TODO/DONE）。
	 * 关键步骤：按枚举返回 completed 过滤条件。
	 * 安全点：未知状态回退为空条件，避免误过滤。
	 * 常见坑：把状态判断散落在主查询方法，造成可读性下降。
	 */
	private statusFilter(status?: TodoStatus): Pick<Prisma.TodoWhereInput, "completed"> | object {
		// DONE -> completed=true
		if (status === "DONE") {
			return { completed: true };
		}

		// TODO -> completed=false
		if (status === "TODO") {
			return { completed: false };
		}

		// ALL 或 undefined -> 不增加 completed 条件。
		return {};
	}

	/**
	 * 目标：把 Prisma Todo 实体映射成 API 返回 DTO。
	 * 输入：Todo 实体。
	 * 关键步骤：字段挑选 -> 日期转 ISO。
	 * 安全点：统一输出格式，避免把内部结构直接暴露。
	 * 常见坑：直接 return Prisma 对象，后续 schema 变动会破坏 API 契约。
	 */
	private toTodoItem(todo: Todo): TodoItem {
		return {
			id: todo.id,
			title: todo.title,
			description: todo.description,
			completed: todo.completed,
			priority: todo.priority,
			dueAt: todo.dueAt ? todo.dueAt.toISOString() : null,
			createdAt: todo.createdAt.toISOString(),
			updatedAt: todo.updatedAt.toISOString(),
		};
	}
}
