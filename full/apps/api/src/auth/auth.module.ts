import { Module } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";

import { RedisModule } from "../redis/redis.module";
import { UsersModule } from "../users/users.module";
import { AuthController } from "./auth.controller";
import { AuthService } from "./auth.service";
import { RolesGuard } from "./guards/roles.guard";
import { JwtStrategy } from "./strategies/jwt.strategy";

/**
 * AuthModule 负责组装鉴权子系统：
 * - Controller: 对外暴露登录/注册/刷新等 HTTP 接口。
 * - Service: 承载鉴权业务逻辑。
 * - Strategy/Guard: 承载认证与授权机制。
 */
@Module({
	// JwtModule 提供 JwtService；Users/Redis 分别提供用户查询与会话存储能力。
	imports: [JwtModule.register({}), UsersModule, RedisModule],
	controllers: [AuthController],
	// RolesGuard 注册在模块内，供 @UseGuards(JwtAuthGuard, RolesGuard) 使用。
	providers: [AuthService, JwtStrategy, RolesGuard],
	// 导出 AuthService，方便其他模块复用鉴权能力（如后续网关模块）。
	exports: [AuthService],
})
export class AuthModule {}
