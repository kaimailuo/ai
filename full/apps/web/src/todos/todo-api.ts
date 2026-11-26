import type {
	BatchCompleteTodosDto,
	BatchCompleteTodosResponse,
	CreateTodoDto,
	QueryTodosParams,
	TodoItem,
	TodoListResponse,
	TodoStatsResponse,
	UpdateTodoDto,
} from "@fullstack/shared";

import { http } from "../api/http";

// 列表接口单独封装查询参数，便于页面复用并保持请求结构稳定。
export async function fetchTodos(params: QueryTodosParams) {
	const response = await http.get<TodoListResponse>("/todos", { params });
	return response.data;
}

// 统计接口用于仪表盘卡片展示，避免前端二次遍历列表。
export async function fetchTodoStats() {
	const response = await http.get<TodoStatsResponse>("/todos/stats");
	return response.data;
}

// 创建接口返回完整实体，支持前端后续做乐观更新。
export async function createTodo(payload: CreateTodoDto) {
	const response = await http.post<TodoItem>("/todos", payload);
	return response.data;
}

// 更新接口按 id 定位，符合 REST 资源语义。
export async function updateTodo(id: number, payload: UpdateTodoDto) {
	const response = await http.patch<TodoItem>(`/todos/${id}`, payload);
	return response.data;
}

// 批量完成接口：用于一次性把多个任务标记为已完成。
export async function batchCompleteTodos(payload: BatchCompleteTodosDto) {
	const response = await http.patch<BatchCompleteTodosResponse>("/todos/batch-complete", payload);
	return response.data;
}

// 删除接口返回 success 标记，前端据此统一处理提示逻辑。
export async function removeTodo(id: number) {
	const response = await http.delete<{ success: true }>(`/todos/${id}`);
	return response.data;
}
