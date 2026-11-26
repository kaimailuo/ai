# 请求生命周期

> 这份文档解决一个关键问题：
> 
> “浏览器发出一个请求之后，后端到底是怎么一步一步处理它的？”

## 1. 总体流程图

```mermaid
flowchart TD
    REQ[浏览器请求] --> CORS[CORS 校验]
    CORS --> PIPE[ValidationPipe<br/>参数校验 / 类型转换]
    PIPE --> GUARD[Guard<br/>是否允许访问]
    GUARD --> CTRL[Controller<br/>接收参数]
    CTRL --> SERVICE[Service<br/>业务逻辑]
    SERVICE --> PRISMA[PrismaService]
    PRISMA --> DB[(MySQL)]

    DB --> PRISMA
    PRISMA --> SERVICE
    SERVICE --> CTRL
    CTRL --> INTERCEPTOR[ResponseInterceptor<br/>统一成功响应]
    INTERCEPTOR --> RES[返回给前端]

    PIPE -.异常.-> FILTER[HttpExceptionFilter<br/>统一错误响应]
    GUARD -.异常.-> FILTER
    CTRL -.异常.-> FILTER
    SERVICE -.异常.-> FILTER
    PRISMA -.异常.-> FILTER
    FILTER --> ERR[返回统一错误 JSON]
```

## 2. 每一步分别在做什么

### 第 1 步：CORS 校验

发生位置：`apps/api/src/main.ts`

作用：

- 判断当前请求来源是否允许跨域访问
- 解决前端和后端不同端口时的浏览器安全限制

你现在的策略是：

- `localhost` / `127.0.0.1` 任意端口允许
- 环境变量白名单允许
- 未知来源拒绝

### 第 2 步：ValidationPipe

发生位置：`apps/api/src/main.ts`

作用：

- 把请求参数转成 DTO
- 自动做类型转换
- 自动做参数校验
- 自动剔除非法字段

例如：

- `page="1"` 会转成 `page=1`
- `email="bad-email"` 会直接返回 400

### 第 3 步：Guard

发生位置：例如 `JwtAuthGuard`

作用：

- 判断这个请求是否需要登录
- 判断携带的 token 是否有效
- 未来还可以扩展到角色权限判断

如果 Guard 不通过，请求不会继续往下走。

### 第 4 步：Controller

作用：

- 定义路由
- 接收参数
- 调用 Service

Controller 不应该做复杂业务判断，它更像“接口入口层”。

### 第 5 步：Service

作用：

- 真正承载业务逻辑
- 组合多步数据处理
- 调用 Prisma 访问数据库
- 抛出业务异常

Service 是你后端最重要的一层。

### 第 6 步：PrismaService

作用：

- 统一管理 Prisma Client 生命周期
- 为业务模块提供数据库访问能力

这层的意义是：

- 避免每个模块都自己 new 数据库客户端
- 把数据库访问入口统一起来

### 第 7 步：MySQL

作用：

- 持久化用户、会话等核心业务数据

注意：

- 业务逻辑不应该直接写在数据库层
- 数据库负责存储，不负责表达业务意图

## 3. 成功响应是怎么统一的

发生位置：`ResponseInterceptor`

当前成功响应会被包装成：

```json
{
  "code": 0,
  "message": "ok",
  "data": {},
  "timestamp": "2026-04-24T00:00:00.000Z"
}
```

这样做的好处：

- 前端读取结构统一
- 日后加埋点、日志、错误处理更方便
- 不会出现某些接口返回数组、某些接口返回对象、某些接口返回字符串的混乱局面

## 4. 异常响应是怎么统一的

发生位置：`HttpExceptionFilter`

当前失败响应会被包装成：

```json
{
  "code": 400,
  "message": ["email must be an email"],
  "data": null,
  "path": "/auth/register",
  "timestamp": "2026-04-24T00:00:00.000Z"
}
```

这样做的好处：

- 前端可以统一处理错误
- 测试时更容易断言
- 日后更容易接日志系统和监控系统

## 5. 以 `/auth/login` 为例看一遍完整链路

```mermaid
sequenceDiagram
    participant B as 浏览器
    participant M as main.ts
    participant G as Jwt/Validation/Guard
    participant C as AuthController
    participant S as AuthService
    participant P as PrismaService
    participant DB as MySQL

    B->>M: POST /auth/login
    M->>G: CORS + ValidationPipe
    G->>C: 参数校验通过
    C->>S: authService.login(dto)
    S->>P: prisma.user.findUnique(email)
    P->>DB: 查询用户
    DB-->>P: 返回用户数据
    P-->>S: 返回用户
    S->>S: 校验密码
    S->>S: 生成 token
    S-->>C: 返回登录结果
    C-->>M: 返回原始结果
    M->>M: ResponseInterceptor 包装响应
    M-->>B: 统一成功 JSON
```

## 6. 你现在最该记住的 3 件事

1. Controller 负责“接”，Service 负责“做”
2. ValidationPipe 负责“挡脏数据”
3. Interceptor / Filter 负责“统一出口”

只要这 3 件事不混，你的后端就会越来越清晰。
