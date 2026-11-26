import { type FormEvent, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";

import { login } from "../auth/auth-api";
import { useAuthStore } from "../auth/auth-store";

// 登录页在成功后会回跳到用户原本访问的受保护路由。
export function LoginPage() {
	const navigate = useNavigate();
	const location = useLocation();
	const setSession = useAuthStore((state) => state.setSession);

	const [email, setEmail] = useState("");
	const [password, setPassword] = useState("");
	const [pending, setPending] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const from = (location.state as { from?: { pathname?: string } } | null)?.from?.pathname ?? "/";

	// 提交后写入全局会话并回跳，避免登录后丢失上下文。
	async function handleSubmit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setPending(true);
		setError(null);

		try {
			const session = await login({ email, password });
			setSession({
				user: session.user,
				accessToken: session.tokens.accessToken,
				refreshToken: session.tokens.refreshToken,
			});
			navigate(from, { replace: true });
		} catch {
			setError("登录失败，请检查邮箱和密码");
		} finally {
			setPending(false);
		}
	}

	return (
		<section className="auth-page">
			<form className="auth-card" onSubmit={handleSubmit}>
				<h1>欢迎回来</h1>
				<p>使用账号登录你的全栈项目控制台。</p>

				<label>
					邮箱
					<input
						type="email"
						value={email}
						onChange={(event) => setEmail(event.target.value)}
						placeholder="dev@example.com"
						required
					/>
				</label>

				<label>
					密码
					<input
						type="password"
						value={password}
						onChange={(event) => setPassword(event.target.value)}
						placeholder="至少 8 位"
						required
					/>
				</label>

				{error ? <div className="form-error">{error}</div> : null}

				<button type="submit" disabled={pending}>
					{pending ? "登录中..." : "登录"}
				</button>

				<div className="form-footer">
					没有账号？<Link to="/register">去注册</Link>
				</div>
			</form>
		</section>
	);
}
