import { Link } from "react-router-dom";

export function AdminPage() {
	return (
		<main className="dashboard-page">
			<section className="panel">
				<h1>管理员区域</h1>
				<p>只有 role = ADMIN 的用户才可访问该页面。</p>
				<p>
					你可以在 API 中请求 <code>GET /auth/admin-check</code> 验证 RBAC。
				</p>
				<Link to="/">返回控制台</Link>
			</section>
		</main>
	);
}
