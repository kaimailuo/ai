import type { AppRole } from "@fullstack/shared";
import { Navigate, Outlet, useLocation } from "react-router-dom";

import { useAuthStore } from "../auth/auth-store";

type ProtectedRouteProps = {
	roles?: AppRole[];
};

// 统一处理登录态与角色权限，避免每个页面重复写跳转逻辑。
export function ProtectedRoute({ roles }: ProtectedRouteProps) {
	const location = useLocation();
	const { accessToken, user, hydrated } = useAuthStore((state) => ({
		accessToken: state.accessToken,
		user: state.user,
		hydrated: state.hydrated,
	}));

	if (!hydrated) {
		return <div className="auth-card">正在加载登录态...</div>;
	}

	if (!accessToken) {
		return <Navigate to="/login" replace state={{ from: location }} />;
	}

	if (roles?.length && (!user || !roles.includes(user.role))) {
		return <Navigate to="/" replace />;
	}

	return <Outlet />;
}
