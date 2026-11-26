import { useEffect } from "react";
import { RouterProvider } from "react-router-dom";

import { getMe } from "./auth/auth-api";
import { useAuthStore } from "./auth/auth-store";
import { router } from "./router";

// 应用根组件负责在启动时恢复登录态并挂载路由。
export default function App() {
	const hydrateFromStorage = useAuthStore((state) => state.hydrateFromStorage);
	const setUser = useAuthStore((state) => state.setUser);
	const clearSession = useAuthStore((state) => state.clearSession);

	useEffect(() => {
		// 先恢复本地 token，再通过 /me 校验会话是否仍然有效。
		hydrateFromStorage();
		const accessToken = useAuthStore.getState().accessToken;
		if (!accessToken) {
			return;
		}

		void getMe()
			.then((user) => {
				setUser(user);
			})
			.catch(() => {
				clearSession();
			});
	}, [hydrateFromStorage, setUser, clearSession]);

	return <RouterProvider router={router} />;
}
