import axios, { type InternalAxiosRequestConfig } from "axios";

import { useAuthStore } from "../auth/auth-store";
import { setStoredTokens } from "../auth/token-storage";

const baseURL = import.meta.env.VITE_API_BASE_URL?.toString().trim() || "http://localhost:3000/api";

type RetryableConfig = InternalAxiosRequestConfig & {
	_retry?: boolean;
};

let refreshPromise: Promise<string | null> | null = null;

// 通过单例 promise 合并并发 401 刷新请求，避免短时间重复刷新 token。
async function refreshAccessToken(): Promise<string | null> {
	// 读取当前全局登录态。
	const state = useAuthStore.getState();
	if (!state.refreshToken) {
		// 没有 refresh token，说明会话无法续期，直接返回 null。
		return null;
	}

	if (!refreshPromise) {
		// 只创建一次 refresh 请求，后续并发请求复用同一个 Promise。
		refreshPromise = axios
			.post<{ accessToken: string; refreshToken: string }>(`${baseURL}/auth/refresh`, {
				refreshToken: state.refreshToken,
			})
			.then((res) => {
				// 刷新成功后，同步写入 localStorage + Zustand 内存状态。
				setStoredTokens({
					accessToken: res.data.accessToken,
					refreshToken: res.data.refreshToken,
				});
				useAuthStore.setState({
					accessToken: res.data.accessToken,
					refreshToken: res.data.refreshToken,
				});
				return res.data.accessToken;
			})
			.catch(() => {
				// 刷新失败说明会话彻底失效，统一清空登录态。
				useAuthStore.getState().clearSession();
				return null;
			})
			.finally(() => {
				// 无论成功失败都释放锁，下一次 401 才能重新触发 refresh。
				refreshPromise = null;
			});
	}

	return refreshPromise;
}

export const http = axios.create({
	baseURL,
	timeout: 15000,
	headers: {
		"Content-Type": "application/json",
	},
});

// 请求发出前自动注入 access token，业务层无需重复写鉴权头。
http.interceptors.request.use((config) => {
	const token = useAuthStore.getState().accessToken;
	if (token) {
		// 动态注入 Authorization 头，保证每次都使用最新 access token。
		config.headers = config.headers ?? {};
		config.headers.Authorization = `Bearer ${token}`;
	}
	return config;
});

// 响应拦截器统一处理 401 并重试，保证登录态自动续期体验。
http.interceptors.response.use(
	(response) => response,
	async (error) => {
		const originalRequest = error.config as RetryableConfig | undefined;

		// 仅处理“首次 401”的业务请求。
		// 非 401、无请求对象、已重试过都直接抛给调用方。
		if (!originalRequest || originalRequest._retry || error.response?.status !== 401) {
			return Promise.reject(error);
		}

		// 打标记防止无限重试。
		originalRequest._retry = true;

		// 尝试静默刷新 access token。
		const newAccessToken = await refreshAccessToken();
		if (!newAccessToken) {
			// 刷新失败，交给业务层处理（通常会跳登录页）。
			return Promise.reject(error);
		}

		// 用新 token 重放原请求，对上层业务做到“无感续期”。
		originalRequest.headers = originalRequest.headers ?? {};
		originalRequest.headers.Authorization = `Bearer ${newAccessToken}`;
		return http.request(originalRequest);
	},
);
