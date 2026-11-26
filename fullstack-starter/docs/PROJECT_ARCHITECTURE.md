# 项目架构总览

> 本项目的目标不是做一个一次性 Demo，而是做一个“麻雀虽小，五脏俱全”的全栈学习项目。
> 
> 所谓“五脏俱全”，意思是：
> 
> - 体量不大，适合学习和复盘
> - 结构完整，尽量贴近真实业务项目
> - 不只关注“功能能跑”，也关注工程化、可维护性和可扩展性

## 1. 系统总览

```mermaid
flowchart LR
    U[用户浏览器] --> WEB[apps/web<br/>React + Vite + TypeScript]
    WEB -->|HTTP / JSON| API[apps/api<br/>NestJS + TypeScript]

    API --> HEALTH[Health 模块]
    API --> USERS[Users 模块]
    API --> AUTH[Auth 模块]

    USERS --> PRISMA[Prisma Client]
    AUTH --> PRISMA
    PRISMA --> MYSQL[(MySQL)]

    HEALTH --> MYSQL
    HEALTH --> REDIS[(Redis)]

    DOCKER[Docker Compose] --> MYSQL
    DOCKER --> REDIS
```

## 2. 这张图你该怎么理解

- 浏览器不直接访问数据库，只访问前端和后端。
- 前端负责：
  - 页面展示
  - 用户交互
  - 发请求给后端
- 后端负责：
  - 路由
  - 参数校验
  - 业务逻辑
  - 鉴权
  - 数据访问
- Prisma 是后端访问数据库的统一入口。
- MySQL 负责持久化数据。
- Redis 当前先用于基础探活，后续会扩展到缓存、限流、异步任务等场景。
- Docker Compose 负责本地依赖环境，不属于业务逻辑本身。

## 3. Monorepo 结构

```mermaid
flowchart TD
    ROOT[fullstack-starter 根目录]

    ROOT --> WEB[apps/web]
    ROOT --> API[apps/api]
    ROOT --> PACKAGES[packages]
    ROOT --> DOCS[docs]
    ROOT --> DOCKER[docker-compose.yml]
    ROOT --> ENV[.env.example]

    WEB --> WEBSRC[src]
    API --> APISRC[src]
    API --> PRISMA[src/prisma]
    API --> COMMON[src/common]
    API --> AUTH[src/auth]
    API --> USERS[src/users]
    API --> HEALTH[src/health]
```

## 4. 各目录职责

### `apps/web`

- 前端应用
- 技术栈：React + Vite + TypeScript
- 主要职责：
  - 页面展示
  - 用户交互
  - 请求 API

### `apps/api`

- 后端应用
- 技术栈：NestJS + TypeScript + Prisma
- 主要职责：
  - 定义接口
  - 参数校验
  - 业务逻辑
  - 鉴权
  - 数据访问

### `apps/api/src/common`

- 放横切能力
- 例如：
  - 统一响应拦截器
  - 统一异常过滤器
  - 后续的守卫、装饰器、权限能力

### `apps/api/src/prisma`

- 放 Prisma 相关文件
- 例如：
  - `schema.prisma`
  - `migrations/`
  - `prisma.service.ts`

### `apps/api/src/auth`

- 放认证授权相关代码
- 例如：
  - 注册
  - 登录
  - JWT 鉴权
  - Refresh Token
  - 登出
  - Roles 装饰器与 RolesGuard

### `apps/api/src/users`

- 放用户领域相关代码
- 例如：
  - 用户创建
  - 用户列表
  - 分页查询
  - 管理员修改用户角色

### `apps/api/src/health`

- 放健康检查相关代码
- 用于验证：
  - API 本身是否可用
  - MySQL 是否可用
  - Redis 是否可用

## 5. 后端的核心分层

你可以把当前后端理解成这几层：

```text
1. Controller 层：接收 HTTP 请求
2. DTO / Pipe 层：做参数校验与类型转换
3. Guard / Strategy 层：做认证与权限判断（JWT、RBAC）
4. Service 层：写业务逻辑
5. Prisma 层：访问数据库
6. MySQL 层：真正存储数据
```

## 6. 当前主线进度

```mermaid
flowchart LR
    A[Monorepo 初始化] --> B[Web / API 跑通]
    B --> C[MySQL + Redis 容器化]
    C --> D[/health 健康检查]
    D --> E[Users 模块 + DTO + 分页]
    E --> F[Prisma 持久化]
    F --> G[统一响应 + 统一异常]
    G --> H[认证基础版]
    H --> I[Refresh Token + 会话]
    I --> J[RBAC 权限]
    J --> K[前后端完整业务闭环]
```

## 7. 学习时最容易犯的错

- 只盯着单个文件看，忽略整体关系
- 只会“照着写”，不知道每层职责边界
- 把 Controller 写成“大杂烩”
- 让数据库模型、响应格式、鉴权逻辑互相耦合

## 8. 正确的学习顺序

建议你以后每次都按这个顺序看项目：

1. 先看系统总览图
2. 再看目录结构
3. 再看一次请求如何流转
4. 最后再进入具体代码文件

这样你不容易在细节里迷路。
