import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";

import { AuthModule } from "./auth/auth.module";
import { validateEnv } from "./config/env.validation";
import { HealthModule } from "./health/health.module";
import { PrismaModule } from "./prisma/prisma.module";
import { RedisModule } from "./redis/redis.module";
import { TodosModule } from "./todos/todos.module";
import { UsersModule } from "./users/users.module";

/**
 * AppModule 是 Nest 的根模块。
 *
 * 对入门同学来说，可以把它理解成“应用总路由表 + 依赖总装配表”：
 * - imports 里放的是业务模块和基础设施模块。
 * - 这些模块加载后，控制器、服务、守卫等能力才会注册到 Nest 容器。
 */
@Module({
	imports: [
		/**
		 * 全局配置模块：
		 * - isGlobal: true 之后，任何模块都能直接注入 ConfigService。
		 * - validate: 启动时执行环境变量校验，避免“带病启动”。
		 */
		ConfigModule.forRoot({
			isGlobal: true,
			validate: validateEnv,
			envFilePath: [".env", ".env.local"],
		}),
		// 基础设施层：数据库与缓存。
		PrismaModule,
		RedisModule,
		// 领域模块：用户、鉴权、任务、健康检查。
		UsersModule,
		AuthModule,
		TodosModule,
		HealthModule,
	],
})
export class AppModule {}
