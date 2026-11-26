# 认证与会话流转

> 这份文档解决的问题是：
> 
> - 用户是怎么注册的？
> - 登录后 token 是怎么来的？
> - `/auth/me` 为什么知道当前是谁？
> - 为什么真实项目还要 Refresh Token 和会话表？

## 1. 当前认证模块的目标

我们不是只做一个“能登录”的 Demo，而是做一个更贴近真实业务的认证系统。

## 1.1 当前代码状态

- 已实现：注册、登录、`/auth/me`
- 已实现：Refresh Token 刷新、服务端会话持久化、登出撤销
- 已实现：RBAC 最小闭环（角色守卫、管理员用户列表、管理员改角色）
- 下一步主线：前端登录态接入与完整业务闭环

当前认证主线会覆盖：

- 注册
- 登录
- Access Token 鉴权
- 获取当前用户
- Refresh Token
- 服务端会话持久化
- 登出与会话撤销
- RBAC（基于角色的访问控制）

## 2.1 RBAC 总览

```mermaid
flowchart TD
    TOKEN[Access Token] --> STRATEGY[JwtStrategy]
    STRATEGY --> USERCTX[request.user]
    USERCTX --> ROLESGUARD[RolesGuard]
    ROLESGUARD --> ADMINROUTE[管理员接口]

    USERCTX -.角色不足.-> FORBIDDEN[403 Forbidden]
```

### 这条链路的重点

- `JwtStrategy` 先把 token 解析成 `request.user`
- `RolesGuard` 再读取 `@Roles(...)` 配置的目标角色
- 只有角色满足要求时，才允许进入管理员接口

## 2. 认证总览图

```mermaid
flowchart TD
    REGISTER[注册] --> USER[(User 表)]
    LOGIN[登录] --> USER
    LOGIN --> ACCESS[Access Token]
    LOGIN --> REFRESH[Refresh Token]
    REFRESH --> SESSION[(RefreshSession 表)]

    ACCESS --> API[受保护接口]
    API --> ME[/auth/me]

    REFRESH --> REFRESH_API[/auth/refresh]
    REFRESH_API --> NEW_ACCESS[新的 Access Token]
    REFRESH_API --> NEW_REFRESH[新的 Refresh Token]

    LOGOUT[/auth/logout] --> SESSION
```

## 3. 注册流程

```mermaid
sequenceDiagram
    participant B as 浏览器
    participant C as AuthController
    participant S as AuthService
    participant DB as MySQL

    B->>C: POST /auth/register
    C->>S: register(dto)
    S->>DB: 按 email 查重
    DB-->>S: 不存在
    S->>S: bcrypt 哈希密码
    S->>DB: 创建 User
    DB-->>S: 返回用户
    S->>S: 签发 access token
    S-->>C: user + accessToken
    C-->>B: 统一成功响应
```

### 注册流程的关键点

- 不允许重复邮箱
- 密码必须先 hash 再落库
- 不返回 `passwordHash`
- 返回给前端的是“安全用户对象”

## 4. 登录流程

```mermaid
sequenceDiagram
    participant B as 浏览器
    participant C as AuthController
    participant S as AuthService
    participant DB as MySQL

    B->>C: POST /auth/login
    C->>S: login(dto)
    S->>DB: 按 email 查询用户
    DB-->>S: 用户 + passwordHash
    S->>S: compare(明文密码, passwordHash)
    S->>S: 签发 access token
    S-->>C: user + accessToken
    C-->>B: 统一成功响应
```

### 登录流程的关键点

- 登录失败时，不暴露“是邮箱错了还是密码错了”
- 统一返回 `Invalid email or password`
- 这样可以减少攻击者枚举账号信息的机会

## 5. Access Token 鉴权流程

```mermaid
sequenceDiagram
    participant B as 浏览器
    participant G as JwtAuthGuard / JwtStrategy
    participant C as AuthController
    participant S as AuthService
    participant DB as MySQL

    B->>G: GET /auth/me + Bearer accessToken
    G->>G: 解析并校验 JWT
    G-->>C: request.user
    C->>S: me(userId)
    S->>DB: 按 id 查用户
    DB-->>S: 用户数据
    S-->>C: 安全用户对象
    C-->>B: 统一成功响应
```

### 这里最关键的一点

`JwtStrategy.validate()` 返回的对象，会被挂到 `request.user` 上。  
所以后面的 `@CurrentUser()` 装饰器，本质上只是“把 request.user 取出来”。

## 6. 为什么还需要 Refresh Token

如果只有 Access Token，会有两个问题：

1. 有效期太长不安全
2. 有效期太短又影响体验

所以真实项目常见做法是：

- Access Token：短期有效，专门用来访问接口
- Refresh Token：长期一点，用来换新的 Access Token

这样就兼顾：

- 安全性
- 用户体验
- 可撤销性

## 7. 为什么要把 Refresh Session 存数据库

因为真实业务里你通常需要这些能力：

- 用户退出登录
- 管理员强制用户下线
- 用户查看“当前登录设备”
- 发现 token 泄漏后撤销某个会话

如果不在服务端保存会话状态，只靠 JWT 本身，很难优雅实现这些能力。

## 8. Refresh Token 流程

```mermaid
sequenceDiagram
    participant B as 浏览器
    participant C as AuthController
    participant S as AuthService
    participant DB as MySQL

    B->>C: POST /auth/refresh + refreshToken
    C->>S: refresh(refreshToken)
    S->>S: 验签 refresh token
    S->>DB: 按 sid 查 RefreshSession
    DB-->>S: session + user
    S->>S: 校验 session 是否撤销/过期/hash 是否匹配
    S->>S: 签发新的 accessToken / refreshToken
    S->>DB: 更新 session 中的 refreshTokenHash
    S-->>C: 新 token + user
    C-->>B: 统一成功响应
```

### 关键安全点

- 数据库不存 refresh token 明文，只存 hash
- refresh 时做“轮换”
- 旧 refresh token 被替换后，再拿旧 token 来刷新应失败

## 9. 登出流程

```mermaid
sequenceDiagram
    participant B as 浏览器
    participant C as AuthController
    participant S as AuthService
    participant DB as MySQL

    B->>C: POST /auth/logout + refreshToken
    C->>S: logout(refreshToken)
    S->>S: 尝试解析 refresh token
    S->>DB: 将对应 session 标记 revokedAt
    S-->>C: success=true
    C-->>B: 统一成功响应
```

### 为什么 logout 做成幂等

因为真实项目里：

- 用户可能重复点击退出
- token 可能已过期
- 前端可能重试请求

所以退出接口通常设计成：

- 尽量不抛“无意义错误”
- 最终目标是“确保这个会话不能再用”

## 10. 当前认证架构你要记住的核心对象

### `User`

- 用户本体
- 存名字、邮箱、密码哈希、角色等

### `Access Token`

- 短期凭证
- 用来访问受保护接口

### `Refresh Token`

- 刷新凭证
- 用来换新 token

### `RefreshSession`

- 服务端会话状态
- 用来撤销、轮换、设备管理、审计

### `Role` / `RolesGuard`

- `Role` 表示用户当前身份（如 `USER`、`ADMIN`）
- `RolesGuard` 负责把“角色要求”真正执行到接口访问控制上

## 11. 新手最容易混淆的点

### 误区 1：登录成功后就不需要数据库了

不对。  
JWT 只是“携带身份信息的票据”，不是数据库的替代品。

### 误区 2：只要有 JWT，就不需要服务端会话

不对。  
如果要做真实业务里的退出登录、踢下线、设备管理，会话状态通常还是要落服务端。

### 误区 3：密码 hash 了就绝对安全

不对。  
密码 hash 只是基础要求，还需要：

- 强密码策略
- 限流
- 登录失败次数控制
- 账号冻结策略
- 审计日志

这些都可以在后续主线里逐步补齐。
