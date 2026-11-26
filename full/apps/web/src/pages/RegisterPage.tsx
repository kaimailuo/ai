import { type FormEvent, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import { register } from "../auth/auth-api";
import { useAuthStore } from "../auth/auth-store";

// 注册页与登录页共享同一会话流，便于新用户立即进入系统。
export function RegisterPage() {
	const navigate = useNavigate();
	const setSession = useAuthStore((state) => state.setSession);

	const [name, setName] = useState("");
	const [email, setEmail] = useState("");
	const [password, setPassword] = useState("");
	const [pending, setPending] = useState(false);
	const [error, setError] = useState<string | null>(null);

	// 注册成功后直接落会话并跳转首页，提升首访体验。
	async function handleSubmit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setPending(true);
		setError(null);

		try {
			const session = await register({ name, email, password });
			setSession({
				user: session.user,
				accessToken: session.tokens.accessToken,
				refreshToken: session.tokens.refreshToken,
			});
			navigate("/", { replace: true });
		} catch {
			setError("注册失败，邮箱可能已被占用");
		} finally {
			setPending(false);
		}
	}

	return (
		<section className="auth-page">
			<form className="auth-card" onSubmit={handleSubmit}>
				<h1>创建账号</h1>
				<p>注册后即可访问受保护的前后端示例能力。</p>

				<label>
					昵称
					<input
						type="text"
						value={name}
						onChange={(event) => setName(event.target.value)}
						placeholder="你的名字"
						minLength={2}
						required
					/>
				</label>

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
						minLength={8}
						required
					/>
				</label>

				{error ? <div className="form-error">{error}</div> : null}

				<button type="submit" disabled={pending}>
					{pending ? "注册中..." : "注册"}
				</button>

				<div className="form-footer">
					已有账号？<Link to="/login">去登录</Link>
				</div>
			</form>
		</section>
	);
}
