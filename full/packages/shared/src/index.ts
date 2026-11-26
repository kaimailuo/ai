export const APP_ROLES = ["USER", "ADMIN"] as const;

export type AppRole = (typeof APP_ROLES)[number];

export interface AuthUser {
	id: number;
	email: string;
	name: string;
	role: AppRole;
	createdAt: string;
	updatedAt: string;
}

export interface LoginDto {
	email: string;
	password: string;
}

export interface RegisterDto extends LoginDto {
	name: string;
}

export interface RefreshTokenDto {
	refreshToken: string;
}

export interface AuthTokens {
	accessToken: string;
	refreshToken: string;
}

export interface AuthSessionResponse {
	user: AuthUser;
	tokens: AuthTokens;
}

export const TODO_PRIORITIES = ["LOW", "MEDIUM", "HIGH"] as const;
export type TodoPriority = (typeof TODO_PRIORITIES)[number];

export const TODO_STATUS = ["ALL", "TODO", "DONE"] as const;
export type TodoStatus = (typeof TODO_STATUS)[number];

export interface TodoItem {
	id: number;
	title: string;
	description: string | null;
	completed: boolean;
	priority: TodoPriority;
	dueAt: string | null;
	createdAt: string;
	updatedAt: string;
}

export interface CreateTodoDto {
	title: string;
	description?: string;
	priority?: TodoPriority;
	dueAt?: string;
}

export interface UpdateTodoDto {
	title?: string;
	description?: string;
	priority?: TodoPriority;
	dueAt?: string | null;
	completed?: boolean;
}

export interface QueryTodosParams {
	page?: number;
	pageSize?: number;
	status?: TodoStatus;
	priority?: TodoPriority;
	keyword?: string;
}

export interface BatchCompleteTodosDto {
	ids: number[];
}

export interface BatchCompleteTodosResponse {
	success: true;
	requestedCount: number;
	updatedCount: number;
	alreadyCompletedCount: number;
}

export interface TodoListResponse {
	items: TodoItem[];
	total: number;
	page: number;
	pageSize: number;
}

export interface TodoStatsResponse {
	total: number;
	completed: number;
	pending: number;
	overdue: number;
}
