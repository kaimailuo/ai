import { NotFoundException } from "@nestjs/common";
import { type Todo, TodoPriority } from "@prisma/client";

import { TodosService } from "./todos.service";

// 工具函数：快速构造 Todo 测试数据，并允许按需覆盖字段。
function buildTodo(partial?: Partial<Todo>): Todo {
	return {
		id: partial?.id ?? 1,
		title: partial?.title ?? "默认任务",
		description: partial?.description ?? null,
		completed: partial?.completed ?? false,
		priority: partial?.priority ?? TodoPriority.MEDIUM,
		dueAt: partial?.dueAt ?? null,
		userId: partial?.userId ?? 1,
		createdAt: partial?.createdAt ?? new Date("2026-01-01T00:00:00.000Z"),
		updatedAt: partial?.updatedAt ?? new Date("2026-01-01T00:00:00.000Z"),
	};
}

describe("TodosService", () => {
	// 最小化 Prisma mock，只保留本测试会用到的方法。
	const prisma = {
		todo: {
			create: jest.fn(),
			findFirst: jest.fn(),
			findMany: jest.fn(),
			count: jest.fn(),
			findUnique: jest.fn(),
			updateMany: jest.fn(),
			update: jest.fn(),
			delete: jest.fn(),
		},
	};

	let service: TodosService;

	beforeEach(() => {
		// 每个测试前清空调用记录，保证断言互不影响。
		jest.clearAllMocks();
		service = new TodosService(prisma as never);
	});

	it("应创建并返回任务", async () => {
		// 模拟数据库创建成功并返回一条 Todo。
		prisma.todo.create.mockResolvedValue(
			buildTodo({
				id: 100,
				title: "实现订单搜索",
				priority: TodoPriority.HIGH,
			}),
		);

		const result = await service.create(1, {
			title: "实现订单搜索",
			priority: "HIGH",
		});

		expect(result.id).toBe(100);
		expect(result.priority).toBe("HIGH");
		expect(prisma.todo.create).toHaveBeenCalledWith(
			// 关键断言：userId 必须由服务端传入，不能丢失。
			expect.objectContaining({ data: expect.objectContaining({ userId: 1 }) }),
		);
	});

	it("应按筛选条件返回任务列表", async () => {
		// 模拟 findMany + count 的分页查询组合。
		prisma.todo.findMany.mockResolvedValue([
			buildTodo({ id: 1, completed: false }),
			buildTodo({ id: 2, completed: false }),
		]);
		prisma.todo.count.mockResolvedValue(2);

		const result = await service.findMany(1, {
			status: "TODO",
			page: 1,
			pageSize: 10,
		});

		expect(result.total).toBe(2);
		expect(result.items).toHaveLength(2);
		expect(prisma.todo.findMany).toHaveBeenCalledWith(
			expect.objectContaining({
				// 核心断言：状态 TODO 会转成 completed=false。
				where: expect.objectContaining({ userId: 1, completed: false }),
			}),
		);
	});

	it("应返回当前用户的单个任务详情", async () => {
		// 模拟按 userId + id 联合查询命中一条记录。
		prisma.todo.findFirst.mockResolvedValue(buildTodo({ id: 9, userId: 1, title: "查看任务详情" }));

		const result = await service.findOne(1, 9);

		expect(result.id).toBe(9);
		expect(result.title).toBe("查看任务详情");
		expect(prisma.todo.findFirst).toHaveBeenCalledWith({
			where: { id: 9, userId: 1 },
		});
	});

	it("查询不存在或非本人任务详情应抛出 NotFoundException", async () => {
		// 模拟联合查询未命中（可能是不存在，也可能是不属于当前用户）。
		prisma.todo.findFirst.mockResolvedValue(null);

		await expect(service.findOne(1, 999)).rejects.toBeInstanceOf(NotFoundException);
	});

	it("应批量完成当前用户任务，并返回更新统计", async () => {
		// 传入重复 id 时，服务会先去重后再执行校验与更新。
		prisma.todo.count.mockResolvedValue(3);
		prisma.todo.updateMany.mockResolvedValue({ count: 2 });

		const result = await service.batchComplete(1, {
			ids: [11, 12, 12, 13],
		});

		expect(prisma.todo.count).toHaveBeenCalledWith({
			where: { userId: 1, id: { in: [11, 12, 13] } },
		});
		expect(prisma.todo.updateMany).toHaveBeenCalledWith({
			where: {
				userId: 1,
				id: { in: [11, 12, 13] },
				completed: false,
			},
			data: { completed: true },
		});
		expect(result).toEqual({
			success: true,
			requestedCount: 3,
			updatedCount: 2,
			alreadyCompletedCount: 1,
		});
	});

	it("批量完成时若包含非本人任务应抛出 NotFoundException", async () => {
		// 请求 2 个 id，但仅 1 条属于当前用户，视为存在越权/不存在场景。
		prisma.todo.count.mockResolvedValue(1);

		await expect(
			service.batchComplete(1, {
				ids: [21, 22],
			}),
		).rejects.toBeInstanceOf(NotFoundException);

		// 未通过完整性校验时，不应执行任何写操作。
		expect(prisma.todo.updateMany).not.toHaveBeenCalled();
	});

	it("更新非本人任务应抛出 NotFoundException", async () => {
		// 模拟查到的任务属于别的用户。
		prisma.todo.findUnique.mockResolvedValue({ userId: 2 });

		await expect(
			service.update(1, 10, {
				completed: true,
			}),
		).rejects.toBeInstanceOf(NotFoundException);
	});
});
