import { Link, useNavigate } from "react-router-dom";

import { logout } from "../auth/auth-api";
import { useAuthStore } from "../auth/auth-store";

// 控制台页作为学习导航入口，集中放置 API 与功能模块跳转。
export function DashboardPage() {
	const navigate = useNavigate();
	const { user, refreshToken, clearSession } = useAuthStore((state) => ({
		user: state.user,
		refreshToken: state.refreshToken,
		clearSession: state.clearSession,
	}));

	// 无论后端接口是否成功，都要本地清理会话避免残留登录态。
	async function handleLogout() {
		try {
			if (refreshToken) {
				await logout({ refreshToken });
			}
		} finally {
			clearSession();
			navigate("/login", { replace: true });
		}
	}

	return (
		<main className="dashboard-page">
			<header className="dashboard-header">
				<div>
					<h1>控制台</h1>
					<p>Monorepo + React + NestJS + MySQL + Redis</p>
				</div>
				<button onClick={handleLogout} type="button">
					退出登录
				</button>
			</header>

			<section className="dashboard-grid">
				<article className="panel">
					<h2>当前用户</h2>
					<p>邮箱：{user?.email ?? "-"}</p>
					<p>昵称：{user?.name ?? "-"}</p>
					<p>角色：{user?.role ?? "-"}</p>
				</article>

				<article className="panel">
					<h2>开发入口</h2>
					<p>
						功能学习：<Link to="/todos">访问完整任务模块</Link>
					</p>
					<p>
						API 文档：
						<a href="http://localhost:3000/api/docs" target="_blank" rel="noreferrer">
							http://localhost:3000/api/docs
						</a>
					</p>
					<p>
						健康检查：
						<a href="http://localhost:3000/api/health" target="_blank" rel="noreferrer">
							http://localhost:3000/api/health
						</a>
					</p>
					<p>
						管理员测试：<Link to="/admin">访问 /admin 页面</Link>
					</p>
				</article>
			</section>
		</main>
	);
}
