const ACCESS_TOKEN_KEY = "fs_access_token";
const REFRESH_TOKEN_KEY = "fs_refresh_token";

export type StoredTokens = {
	accessToken: string | null;
	refreshToken: string | null;
};

// 统一读取入口，避免业务代码散落 localStorage key 细节。
export function getStoredTokens(): StoredTokens {
	return {
		accessToken: localStorage.getItem(ACCESS_TOKEN_KEY),
		refreshToken: localStorage.getItem(REFRESH_TOKEN_KEY),
	};
}

// 统一写入逻辑，确保 access/refresh token 状态始终同步。
export function setStoredTokens(tokens: StoredTokens) {
	if (tokens.accessToken) {
		localStorage.setItem(ACCESS_TOKEN_KEY, tokens.accessToken);
	} else {
		localStorage.removeItem(ACCESS_TOKEN_KEY);
	}

	if (tokens.refreshToken) {
		localStorage.setItem(REFRESH_TOKEN_KEY, tokens.refreshToken);
	} else {
		localStorage.removeItem(REFRESH_TOKEN_KEY);
	}
}

// 清空封装便于登出、401 失效等多个场景复用。
export function clearStoredTokens() {
	localStorage.removeItem(ACCESS_TOKEN_KEY);
	localStorage.removeItem(REFRESH_TOKEN_KEY);
}
