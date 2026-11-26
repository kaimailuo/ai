import { Controller, Get } from "@nestjs/common";

import { PrismaService } from "../prisma/prisma.service";
import { RedisService } from "../redis/redis.service";

@Controller("health")
export class HealthController {
	constructor(
		private readonly prisma: PrismaService,
		private readonly redis: RedisService,
	) {}

	// 同时探活 DB 与 Redis，确保 API 依赖链路整体可用而非仅进程存活。
	@Get()
	async health() {
		// 并行探活：减少健康检查接口总耗时。
		const [, redis] = await Promise.all([this.prisma.$queryRaw`SELECT 1`, this.redis.ping()]);

		// 统一返回结构，便于监控系统解析（如 Prometheus/Grafana/健康探针）。
		return {
			status: "ok",
			// 这里只要 SQL 能执行成功，就说明数据库连通正常。
			db: "up",
			// Redis ping 返回 PONG 代表可读写状态正常。
			redis: redis === "PONG" ? "up" : "down",
			timestamp: new Date().toISOString(),
		};
	}
}
