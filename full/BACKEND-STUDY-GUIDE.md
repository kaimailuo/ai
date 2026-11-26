# Backend Study Guide

这份指南是给“前端转全栈”的学习路线，目标是带你系统看懂这个 NestJS 后端。

## 0. 建议学习方式

- 先跑起来再看代码：先把接口跑通，带着问题读代码效率最高。
- 每看完一个文件，做一次“口述复盘”：这个文件负责什么、输入输出是什么、安全边界在哪。
- 每个模块都按固定框架理解：`Controller -> Service -> DTO -> Guard/Strategy -> Prisma`。

## 1. 从哪里开始（按顺序）

1. 启动入口与全局行为
   - `apps/api/src/main.ts`
   - 看点：全局前缀、ValidationPipe、Swagger、CORS

2. 根模块装配
   - `apps/api/src/app.module.ts`
   - 看点：模块依赖关系、Config 全局化

3. 鉴权主链路（最重要）
   - `apps/api/src/auth/auth.controller.ts`
   - `apps/api/src/auth/auth.service.ts`
   - `apps/api/src/auth/strategies/jwt.strategy.ts`
   - `apps/api/src/auth/guards/jwt-auth.guard.ts`
   - `apps/api/src/auth/guards/roles.guard.ts`
   - 看点：登录、refresh 轮转、Redis 会话失效、RBAC

4. Todo 业务模块（完整 CRUD 示例）
   - `apps/api/src/todos/todos.controller.ts`
   - `apps/api/src/todos/todos.service.ts`
   - `apps/api/src/todos/dto/*.ts`
   - 看点：分页筛选、所有权校验、统计聚合、三态更新、批量完成

5. 基础设施层
   - `apps/api/src/prisma/prisma.service.ts`
   - `apps/api/src/redis/redis.service.ts`
   - `apps/api/src/config/env.validation.ts`
   - 看点：连接生命周期、配置校验、会话存储

6. 测试怎么写
   - `apps/api/src/auth/auth.service.spec.ts`
   - `apps/api/src/todos/todos.service.spec.ts`
   - 看点：mock 边界、断言关键行为而不是细枝末节

## 2. 你要重点理解的 8 个概念

1. DTO 是“运行时校验规则”，不只是 TypeScript 类型。
2. Controller 要薄，Service 承载业务。
3. Guard/Strategy 负责认证与授权，不把权限判断散落到业务函数。
4. Refresh Token 必须可失效（Redis 会话 + 轮转）。
5. 不信任客户端的 userId，归属一律从 `request.user` 注入。
6. 列表接口要同时返回 `items + total`，分页才完整。
7. 写操作先做 ownership 校验，再做业务更新。
8. API 返回用 DTO 映射，避免直接暴露数据库实体。

## 3. 跟着做 6 个练习（建议顺序）

1. 给 Todo 增加 `GET /todos/:id`，并复用所有权校验。
2. 升级批量完成接口 `PATCH /todos/batch-complete`：支持 dry-run 或返回失败 id 明细。
3. 给 Auth 增加密码复杂度校验（大写/数字/特殊字符）。
4. 给 refresh 增加“设备维度会话”设计（在 Redis key 加 deviceId）。
5. 给 TodosService 增加关键字搜索的最小长度限制（例如 >=2）。
6. 为新增接口写对应的 service 单元测试。

## 4. 读代码时的自检问题（每个方法都问自己）

- 这个方法的输入是否可信？不可信时在哪里校验？
- 这个方法有没有跨用户越权风险？
- 这个方法失败时会暴露哪些内部信息？
- 这个方法的输出是否稳定、可预测、字段最小化？
- 这个方法如果高并发会不会有竞态问题？

## 5. 常用调试路线

- 登录异常：从 `AuthController.login -> AuthService.login -> UsersService.findByEmail` 逆向查。
- refresh 失败：重点看 `verifyRefreshToken` 和 Redis `refresh:<userId>:<jti>` 是否存在。
- 路由 403/401：看 Guard 顺序与 `request.user` 是否注入。
- Todo 查不到：优先确认 ownership 校验是否命中。

## 6. 学习里程碑（你可以打卡）

- 我能解释清楚 access token 和 refresh token 的职责区别。
- 我能说清为什么 refresh 要轮转。
- 我能独立写一个带 ownership 校验的 CRUD 接口。
- 我能给新增接口写出最小可用单元测试。

做到这 4 点，你已经完成了从“能看懂”到“能独立扩展”的关键跨越。
