import {
	TODO_PRIORITIES,
	TODO_STATUS,
	type TodoItem,
	type TodoListResponse,
} from "@fullstack/shared";
import { type FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";

import {
	batchCompleteTodos,
	createTodo,
	fetchTodoStats,
	fetchTodos,
	removeTodo,
	updateTodo,
} from "../todos/todo-api";

type TodoForm = {
	title: string;
	description: string;
	priority: "LOW" | "MEDIUM" | "HIGH";
	dueAt: string;
};

const defaultForm: TodoForm = {
	title: "",
	description: "",
	priority: "MEDIUM",
	dueAt: "",
};

// 完整任务模块页：覆盖 CRUD、筛选、分页和统计，便于系统化学习全栈流程。
export function TodosPage() {
	// 表单状态：用于创建新任务。
	const [form, setForm] = useState<TodoForm>(defaultForm);
	// 列表筛选状态：status/priority/keyword + 分页。
	const [status, setStatus] = useState<(typeof TODO_STATUS)[number]>("ALL");
	const [priorityFilter, setPriorityFilter] = useState<"ALL" | (typeof TODO_PRIORITIES)[number]>(
		"ALL",
	);
	const [keyword, setKeyword] = useState("");
	const [page, setPage] = useState(1);
	const [pageSize] = useState(8);

	// 页面过程状态：加载中、提交中、错误提示。
	const [loading, setLoading] = useState(false);
	const [submitting, setSubmitting] = useState(false);
	const [batchSubmitting, setBatchSubmitting] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [todos, setTodos] = useState<TodoListResponse>({
		items: [],
		total: 0,
		page: 1,
		pageSize,
	});
	const [stats, setStats] = useState({ total: 0, completed: 0, pending: 0, overdue: 0 });
	const [selectedTodoIds, setSelectedTodoIds] = useState<number[]>([]);

	// 由 total/pageSize 推导总页数，最少为 1 页。
	const maxPage = useMemo(
		() => Math.max(1, Math.ceil(todos.total / pageSize)),
		[todos.total, pageSize],
	);

	// 当前页可见任务 id 集合：用于选择框、全选、批量操作参数。
	const visibleTodoIds = useMemo(() => todos.items.map((todo) => todo.id), [todos.items]);
	const visibleTodoIdSet = useMemo(() => new Set(visibleTodoIds), [visibleTodoIds]);

	// 已选任务 id 集合：用于 O(1) 判断某条任务是否被勾选。
	const selectedTodoIdSet = useMemo(() => new Set(selectedTodoIds), [selectedTodoIds]);

	// 仅统计“当前页仍可见”的选中项，避免翻页后误用旧 id。
	const selectedVisibleIds = useMemo(
		() => selectedTodoIds.filter((id) => visibleTodoIdSet.has(id)),
		[selectedTodoIds, visibleTodoIdSet],
	);

	// 本页全选判定：当前页有数据且选中数量等于当前页任务数。
	const allVisibleSelected =
		todos.items.length > 0 && selectedVisibleIds.length === todos.items.length;

	// 聚合列表与统计请求，保证页面数据在同一刷新节奏下更新。
	const loadData = useCallback(async () => {
		setLoading(true);
		setError(null);

		try {
			// 列表 + 统计并行请求，减少页面等待时间。
			const [list, statResult] = await Promise.all([
				fetchTodos({
					page,
					pageSize,
					status,
					keyword: keyword.trim() || undefined,
					priority: priorityFilter === "ALL" ? undefined : priorityFilter,
				}),
				fetchTodoStats(),
			]);

			// 两份数据都成功后再统一更新页面。
			setTodos(list);
			setStats(statResult);
		} catch {
			setError("加载任务失败，请稍后重试");
		} finally {
			setLoading(false);
		}
	}, [keyword, page, pageSize, priorityFilter, status]);

	useEffect(() => {
		// 依赖变化自动刷新：分页变化、筛选变化都会触发。
		void loadData();
	}, [loadData]);

	useEffect(() => {
		// 当列表变化（翻页/筛选/刷新）后，清理不在当前页的旧选中项。
		setSelectedTodoIds((prev) => {
			const next = prev.filter((id) => visibleTodoIdSet.has(id));
			return next.length === prev.length ? prev : next;
		});
	}, [visibleTodoIdSet]);

	// 创建后回到第一页并重载数据，确保新任务可立即可见。
	async function handleCreate(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setSubmitting(true);
		setError(null);

		try {
			// datetime-local 产出的本地时间字符串，提交前转成 ISO 便于后端统一处理。
			await createTodo({
				title: form.title,
				description: form.description || undefined,
				priority: form.priority,
				dueAt: form.dueAt ? new Date(form.dueAt).toISOString() : undefined,
			});
			// 创建成功后重置表单并回到第一页，确保新任务可见。
			setForm(defaultForm);
			setPage(1);
			await loadData();
		} catch {
			setError("创建任务失败，请检查输入内容");
		} finally {
			setSubmitting(false);
		}
	}

	// 通过 patch completed 字段实现“完成/恢复”轻量切换。
	async function handleToggle(todo: TodoItem) {
		setError(null);
		try {
			// 只更新 completed 字段，属于最轻量的 patch 操作。
			await updateTodo(todo.id, { completed: !todo.completed });
			await loadData();
		} catch {
			setError("更新任务失败，请重试");
		}
	}

	// 删除后重载列表，保持分页统计与服务端一致。
	async function handleDelete(id: number) {
		setError(null);
		try {
			// 删除后重新拉取，确保列表、分页、统计三者保持一致。
			await removeTodo(id);
			await loadData();
		} catch {
			setError("删除任务失败，请重试");
		}
	}

	// 切换单条任务勾选状态：已选则取消，未选则加入。
	function toggleSelectTodo(id: number) {
		setSelectedTodoIds((prev) =>
			prev.includes(id) ? prev.filter((currentId) => currentId !== id) : [...prev, id],
		);
	}

	// 本页全选/取消全选：仅影响当前可见任务，避免跨页误操作。
	function toggleSelectAllVisible() {
		setSelectedTodoIds((prev) => {
			if (allVisibleSelected) {
				// 如果已全选，则移除当前页所有 id（保留其他页的 id；本页面策略下通常没有）。
				return prev.filter((id) => !visibleTodoIdSet.has(id));
			}

			// 如果未全选，则把当前页 id 合并进已选集合。
			const merged = new Set(prev);
			for (const id of visibleTodoIds) {
				merged.add(id);
			}

			return Array.from(merged);
		});
	}

	// 批量完成：把当前页已选 id 一次性提交到后端批量接口。
	async function handleBatchComplete() {
		if (selectedVisibleIds.length === 0) {
			return;
		}

		setBatchSubmitting(true);
		setError(null);

		try {
			await batchCompleteTodos({ ids: selectedVisibleIds });
			// 提交成功后清空勾选，避免用户误以为仍未处理。
			setSelectedTodoIds([]);
			await loadData();
		} catch {
			setError("批量完成失败，请重试");
		} finally {
			setBatchSubmitting(false);
		}
	}

	return (
		<main className="dashboard-page">
			<div className="todos-layout">
				<header className="dashboard-header">
					<div>
						<h1>任务模块（学习版）</h1>
						<p>一个完整的 CRUD + 查询筛选 + 统计示例</p>
					</div>
					<Link to="/">返回控制台</Link>
				</header>

				<section className="todos-stats">
					<article className="panel stat-card">
						<h2>总任务</h2>
						<strong>{stats.total}</strong>
					</article>
					<article className="panel stat-card">
						<h2>已完成</h2>
						<strong>{stats.completed}</strong>
					</article>
					<article className="panel stat-card">
						<h2>进行中</h2>
						<strong>{stats.pending}</strong>
					</article>
					<article className="panel stat-card">
						<h2>已逾期</h2>
						<strong>{stats.overdue}</strong>
					</article>
				</section>

				<section className="todos-main">
					<form className="panel todo-form" onSubmit={handleCreate}>
						<h2>创建任务</h2>
						<label>
							标题
							<input
								value={form.title}
								onChange={(event) => setForm((prev) => ({ ...prev, title: event.target.value }))}
								placeholder="例如：实现订单查询 API"
								required
								minLength={2}
							/>
						</label>

						<label>
							描述
							<textarea
								value={form.description}
								onChange={(event) =>
									setForm((prev) => ({ ...prev, description: event.target.value }))
								}
								placeholder="补充需求细节"
							/>
						</label>

						<div className="form-row">
							<label>
								优先级
								<select
									value={form.priority}
									onChange={(event) =>
										setForm((prev) => ({
											...prev,
											priority: event.target.value as TodoForm["priority"],
										}))
									}
								>
									{TODO_PRIORITIES.map((item) => (
										<option key={item} value={item}>
											{item}
										</option>
									))}
								</select>
							</label>

							<label>
								截止时间
								<input
									type="datetime-local"
									value={form.dueAt}
									onChange={(event) => setForm((prev) => ({ ...prev, dueAt: event.target.value }))}
								/>
							</label>
						</div>

						<button type="submit" disabled={submitting}>
							{submitting ? "提交中..." : "创建任务"}
						</button>
					</form>

					<section className="panel todo-list-panel">
						<header className="todo-list-header">
							<h2>任务列表</h2>
							<div className="filters-row">
								<input
									value={keyword}
									onChange={(event) => {
										setPage(1);
										setKeyword(event.target.value);
									}}
									placeholder="搜索标题或描述"
								/>
								<select
									value={status}
									onChange={(event) => {
										setPage(1);
										setStatus(event.target.value as (typeof TODO_STATUS)[number]);
									}}
								>
									{TODO_STATUS.map((item) => (
										<option key={item} value={item}>
											{item}
										</option>
									))}
								</select>
								<select
									value={priorityFilter}
									onChange={(event) => {
										setPage(1);
										setPriorityFilter(
											event.target.value as "ALL" | (typeof TODO_PRIORITIES)[number],
										);
									}}
								>
									<option value="ALL">ALL</option>
									{TODO_PRIORITIES.map((item) => (
										<option key={item} value={item}>
											{item}
										</option>
									))}
								</select>
							</div>
							<div className="todo-list-toolbar">
								<label className="todo-select-all">
									<input
										type="checkbox"
										checked={allVisibleSelected}
										onChange={toggleSelectAllVisible}
										disabled={todos.items.length === 0 || loading || batchSubmitting}
									/>
									<span>本页全选</span>
								</label>

								<div className="batch-actions">
									<span>已选 {selectedVisibleIds.length} 项</span>
									<button
										type="button"
										onClick={() => void handleBatchComplete()}
										disabled={selectedVisibleIds.length === 0 || batchSubmitting}
									>
										{batchSubmitting ? "批量处理中..." : "批量完成选中项"}
									</button>
								</div>
							</div>
						</header>

						{error ? <div className="form-error">{error}</div> : null}
						{loading ? <p>加载中...</p> : null}

						<ul className="todo-list">
							{todos.items.map((todo) => (
								<li key={todo.id} className={`todo-item ${todo.completed ? "done" : ""}`}>
									<div className="todo-main-info">
										<label className="todo-select" aria-label={`选择任务 ${todo.title}`}>
											<input
												type="checkbox"
												checked={selectedTodoIdSet.has(todo.id)}
												onChange={() => toggleSelectTodo(todo.id)}
											/>
										</label>
										<div>
											<strong>{todo.title}</strong>
											<p>{todo.description ?? "无描述"}</p>
											<small>
												优先级 {todo.priority}
												{todo.dueAt ? ` · 截止 ${new Date(todo.dueAt).toLocaleString()}` : ""}
											</small>
										</div>
									</div>
									<div className="todo-actions">
										<button type="button" onClick={() => handleToggle(todo)}>
											{todo.completed ? "恢复" : "完成"}
										</button>
										<button
											type="button"
											className="danger-btn"
											onClick={() => handleDelete(todo.id)}
										>
											删除
										</button>
									</div>
								</li>
							))}
						</ul>

						<footer className="pager-row">
							<button
								type="button"
								disabled={page <= 1}
								onClick={() => setPage((prev) => prev - 1)}
							>
								上一页
							</button>
							<span>
								第 {page} / {maxPage} 页
							</span>
							<button
								type="button"
								disabled={page >= maxPage}
								onClick={() => setPage((prev) => prev + 1)}
							>
								下一页
							</button>
						</footer>
					</section>
				</section>
			</div>
		</main>
	);
}
