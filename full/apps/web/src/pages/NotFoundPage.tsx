import { Link } from "react-router-dom";

export function NotFoundPage() {
	return (
		<main className="dashboard-page">
			<section className="panel">
				<h1>页面不存在</h1>
				<p>你访问的路径未匹配到路由。</p>
				<Link to="/">返回首页</Link>
			</section>
		</main>
	);
}
