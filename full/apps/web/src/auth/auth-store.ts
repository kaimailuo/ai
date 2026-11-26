import { type AuthUser } from "@fullstack/shared";
import { create } from "zustand";

import { clearStoredTokens, getStoredTokens, setStoredTokens } from "./token-storage";

type AuthState = {
	user: AuthUser | null;
	accessToken: string | null;
	refreshToken: string | null;
	hydrated: boolean;
	setSession: (params: { user: AuthUser; accessToken: string; refreshToken: string }) => void;
	setUser: (user: AuthUser | null) => void;
	clearSession: () => void;
	hydrateFromStorage: () => void;
};

export const useAuthStore = create<AuthState>((set) => ({
	user: null,
	accessToken: null,
	refreshToken: null,
	hydrated: false,

	// 登录/注册成功后一次性写入状态与持久化 token。
	setSession: ({ user, accessToken, refreshToken }) => {
		// 先持久化，确保页面刷新后仍能恢复登录态。
		setStoredTokens({ accessToken, refreshToken });
		// 再更新内存状态，让当前页面立即响应。
		set({ user, accessToken, refreshToken, hydrated: true });
	},

	// 用户资料刷新后单独更新 user，避免影响 token 状态。
	setUser: (user) => {
		// 资料变更不应该动到 token，避免引入不必要副作用。
		set({ user });
	},

	// 失效会话统一清理，避免页面继续使用过期 token。
	clearSession: () => {
		// 先清本地存储，再清内存，保证两边状态一致。
		clearStoredTokens();
		set({ user: null, accessToken: null, refreshToken: null, hydrated: true });
	},

	// 应用启动时先从本地恢复 token，再决定是否请求 /me。
	hydrateFromStorage: () => {
		// 只恢复 token，user 交给 /me 回源获取，避免拿到过期资料。
		const tokens = getStoredTokens();
		set({
			accessToken: tokens.accessToken,
			refreshToken: tokens.refreshToken,
			hydrated: true,
		});
	},
}));
