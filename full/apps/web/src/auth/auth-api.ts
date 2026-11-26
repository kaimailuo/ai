import type {
	AuthSessionResponse,
	AuthTokens,
	AuthUser,
	LoginDto,
	RefreshTokenDto,
	RegisterDto,
} from "@fullstack/shared";

import { http } from "../api/http";

// 登录返回会话对象，前端一次请求即可完成用户态初始化。
export async function login(payload: LoginDto) {
	const response = await http.post<AuthSessionResponse>("/auth/login", payload);
	return response.data;
}

// 注册与登录保持一致的返回结构，降低页面逻辑分支。
export async function register(payload: RegisterDto) {
	const response = await http.post<AuthSessionResponse>("/auth/register", payload);
	return response.data;
}

// token 刷新接口独立封装，便于拦截器复用。
export async function refreshToken(payload: RefreshTokenDto) {
	const response = await http.post<AuthTokens>("/auth/refresh", payload);
	return response.data;
}

// me 接口用于应用启动后恢复当前用户资料。
export async function getMe() {
	const response = await http.get<AuthUser>("/auth/me");
	return response.data;
}

// 退出登录时同步通知后端失效 refresh token。
export async function logout(payload: RefreshTokenDto) {
	const response = await http.post<{ success: true }>("/auth/logout", payload);
	return response.data;
}
