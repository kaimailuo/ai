# Fullstack Monorepo Starter

面向前端工程师转全栈的开箱即用模板：

- 前端：React + TypeScript + Vite + Zustand + React Router
- 后端：NestJS + Prisma + MySQL + Redis + JWT 鉴权 + RBAC
- Monorepo：pnpm workspace + Turborepo
- 基础设施：Docker Compose (MySQL/Redis/Adminer)
- 学习模块：完整 Todo 模块（CRUD + 筛选 + 分页 + 统计）

## 1. 快速开始

```bash
pnpm install
pnpm docker:up
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env
pnpm --filter @fullstack/api prisma:generate
pnpm --filter @fullstack/api prisma:migrate
pnpm db:seed
pnpm dev
```

启动后访问：

- Web: `http://localhost:5173`
- API Swagger: `http://localhost:3000/api/docs`
- Health: `http://localhost:3000/api/health`
- Adminer: `http://localhost:8080`

## 2. 目录结构

```text
apps/
  api/        # NestJS 后端
  web/        # React 前端
packages/
  shared/     # 前后端共享类型
infra/
  docker-compose.yml
```

## 3. 鉴权与权限

- `POST /auth/register` 注册
- `POST /auth/login` 登录
- `POST /auth/refresh` 刷新 access token（refresh token 轮转）
- `POST /auth/logout` 退出并让 refresh token 失效
- `GET /auth/me` 获取当前用户
- `GET /auth/admin-check` 管理员权限示例（`ADMIN`）

refresh token 通过 Redis 存储 hash，实现会话失效与轮转。

## 4. Todo 学习模块

后端接口：

- `POST /todos` 创建任务
- `GET /todos` 分页查询（支持 `status/priority/keyword`）
- `GET /todos/:id` 查询单个任务详情（含所有权隔离）
- `GET /todos/stats` 统计总量、完成、待办、逾期
- `PATCH /todos/batch-complete` 批量标记完成（含归属校验与更新统计）
- `PATCH /todos/:id` 更新任务（如完成状态切换）
- `DELETE /todos/:id` 删除任务

前端页面：

- `http://localhost:5173/todos`
- 入口：控制台首页中的“访问完整任务模块”

## 5. 测试

```bash
pnpm test
pnpm --filter @fullstack/api test
pnpm --filter @fullstack/web test
```

- API 测试：Jest（服务层单元测试）
- Web 测试：Vitest + Testing Library（页面与工具函数测试）

## 6. 常用命令

```bash
pnpm dev
pnpm build
pnpm lint
pnpm typecheck
pnpm test
pnpm docker:up
pnpm docker:down
pnpm db:migrate
pnpm db:seed
```

## 7. 默认种子账号

运行 `pnpm db:seed` 后自动创建管理员账号（可在 `apps/api/.env` 覆盖）：

- Email: `admin@example.com`
- Password: `Admin@123456`

## 8. 生产建议

- 将 refresh token 改为 HttpOnly + Secure Cookie
- 引入 API 限流与审计日志
- 增加单元测试/E2E 测试（Auth、RBAC、刷新链路）
- 接入 CI（lint/typecheck/test/build）

## 9. 学习指南

- 后端学习路线见：`BACKEND-STUDY-GUIDE.md`
