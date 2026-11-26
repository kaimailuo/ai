# 常用命令（教学注释版）

> 说明：本文件用于补充“之前已给出的命令”，每条命令都带注释，方便复盘。

## 1) 基础服务（MySQL + Redis）

```bash
# 在项目根目录启动容器（后台运行）
docker compose up -d

# 查看容器状态与健康检查结果
docker compose ps

# 停止并删除容器（保留数据卷）
docker compose down

# 停止并删除容器 + 数据卷（会清空数据库数据）
# 谨慎使用：仅在本地重置环境时执行
docker compose down -v
```

## 2) 前后端开发启动

```bash
# 启动 API（NestJS，默认 3000）
pnpm --filter ./apps/api dev

# 启动 Web（Vite，端口可能变化）
pnpm --filter ./apps/web dev
```

## 3) 质量检查

```bash
# API 代码规范检查（会自动修复可修复项）
pnpm --filter ./apps/api lint

# API 类型检查（不产出构建文件）
pnpm --filter ./apps/api typecheck

# Web 类型检查
pnpm --filter ./apps/web typecheck
```

## 4) Prisma（MySQL）

```bash
# 进入 API 子项目目录（Prisma 配置在这里）
cd /Users/kaimailuo/projects/lwj/ai/fullstack-starter/apps/api

# 校验 schema 与配置是否有效
pnpm exec prisma validate

# 生成 Prisma Client（修复 PrismaClient 导出问题时常用）
pnpm exec prisma generate

# 生成并应用迁移（开发环境）
# 需要具备 shadow database 权限或配置 shadowDatabaseUrl
pnpm exec prisma migrate dev --name init_users
```

## 5) 健康检查与接口验证

```bash
# 检查 API 健康状态（应返回 status: ok 或 degraded）
curl http://localhost:3000/health

# 创建用户（示例）
curl -X POST http://localhost:3000/users \
  -H "Content-Type: application/json" \
  -d '{"name":"Kai","email":"kai@example.com"}'

# 分页查询用户（示例）
curl "http://localhost:3000/users?page=1&pageSize=10"
```

## 6) 认证接口验证

```bash
# 注册：创建新用户，并返回 accessToken / refreshToken / user
curl -X POST http://localhost:3000/auth/register \
  -H "Content-Type: application/json" \
  -d '{"name":"Kai","email":"kai@example.com","password":"Passw0rd!"}'

# 登录：使用邮箱密码换取新的 accessToken / refreshToken
curl -X POST http://localhost:3000/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"kai@example.com","password":"Passw0rd!"}'

# 获取当前用户：需要把 <accessToken> 替换成真实 token
curl http://localhost:3000/auth/me \
  -H "Authorization: Bearer <accessToken>"

# 刷新令牌：需要把 <refreshToken> 替换成真实 token
curl -X POST http://localhost:3000/auth/refresh \
  -H "Content-Type: application/json" \
  -d '{"refreshToken":"<refreshToken>"}'

# 退出登录：撤销当前 refresh session
curl -X POST http://localhost:3000/auth/logout \
  -H "Content-Type: application/json" \
  -d '{"refreshToken":"<refreshToken>"}'
```

## 7) RBAC 与管理员验证

```bash
# 本地学习环境下，把某个用户提升为管理员。
# 说明：真实业务里通常会通过后台管理界面、初始化种子数据或运维流程完成，
# 这里直接改数据库是为了帮助你快速验证 RBAC 全链路。
docker exec -i fs_mysql mysql -uapp -papp app_db \
  -e "UPDATE User SET role='ADMIN' WHERE email='kai@example.com';"

# 管理员访问用户列表（把 <adminAccessToken> 替换为管理员 token）
curl "http://localhost:3000/users?page=1&pageSize=10" \
  -H "Authorization: Bearer <adminAccessToken>"

# 管理员修改用户角色（把 <adminAccessToken> 替换为管理员 token）
curl -X PATCH http://localhost:3000/users/2/role \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <adminAccessToken>" \
  -d '{"role":"ADMIN"}'
```

## 8) 根脚本说明

- `pnpm dev`：并行启动 workspace 中定义了 `dev` 的包。
- `pnpm build`：构建所有包。
- `pnpm lint`：检查所有包 lint。
- `pnpm typecheck`：检查所有包 TypeScript 类型。
