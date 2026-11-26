import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import * as todoApi from "../../todos/todo-api";
import { TodosPage } from "../TodosPage";

vi.mock("../../todos/todo-api", async () => {
	const actual = await vi.importActual<typeof todoApi>("../../todos/todo-api");
	return {
		...actual,
		fetchTodos: vi.fn(),
		fetchTodoStats: vi.fn(),
		createTodo: vi.fn(),
		batchCompleteTodos: vi.fn(),
		updateTodo: vi.fn(),
		removeTodo: vi.fn(),
	};
});

describe("TodosPage", () => {
	beforeEach(() => {
		vi.resetAllMocks();

		vi.mocked(todoApi.fetchTodos).mockResolvedValue({
			items: [
				{
					id: 1,
					title: "实现任务模块",
					description: "包含 CRUD、筛选与分页",
					completed: false,
					priority: "HIGH",
					dueAt: null,
					createdAt: "2026-04-22T10:00:00.000Z",
					updatedAt: "2026-04-22T10:00:00.000Z",
				},
			],
			total: 1,
			page: 1,
			pageSize: 8,
		});
		vi.mocked(todoApi.fetchTodoStats).mockResolvedValue({
			total: 1,
			completed: 0,
			pending: 1,
			overdue: 0,
		});
		vi.mocked(todoApi.createTodo).mockResolvedValue({
			id: 2,
			title: "新任务",
			description: null,
			completed: false,
			priority: "MEDIUM",
			dueAt: null,
			createdAt: "2026-04-22T10:00:00.000Z",
			updatedAt: "2026-04-22T10:00:00.000Z",
		});
		vi.mocked(todoApi.batchCompleteTodos).mockResolvedValue({
			success: true,
			requestedCount: 1,
			updatedCount: 1,
			alreadyCompletedCount: 0,
		});
	});

	it("应渲染统计与任务列表", async () => {
		render(
			<MemoryRouter>
				<TodosPage />
			</MemoryRouter>,
		);

		expect(await screen.findByText("任务模块（学习版）")).toBeInTheDocument();
		expect(await screen.findByText("实现任务模块")).toBeInTheDocument();
		expect(await screen.findByText("总任务")).toBeInTheDocument();
	});

	it("创建任务后应调用 createTodo", async () => {
		render(
			<MemoryRouter>
				<TodosPage />
			</MemoryRouter>,
		);

		const user = userEvent.setup();
		await user.type(await screen.findByPlaceholderText("例如：实现订单查询 API"), "补充测试");
		await user.click(screen.getByRole("button", { name: "创建任务" }));

		await waitFor(() => {
			expect(todoApi.createTodo).toHaveBeenCalledTimes(1);
		});
	});

	it("批量完成应调用 batchCompleteTodos", async () => {
		render(
			<MemoryRouter>
				<TodosPage />
			</MemoryRouter>,
		);

		const user = userEvent.setup();
		await user.click(await screen.findByLabelText("选择任务 实现任务模块"));
		await user.click(screen.getByRole("button", { name: "批量完成选中项" }));

		await waitFor(() => {
			expect(todoApi.batchCompleteTodos).toHaveBeenCalledWith({ ids: [1] });
		});
	});
});
