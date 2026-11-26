import { Injectable, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { PrismaClient } from "@prisma/client";

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
	// 模块初始化时建立数据库连接，提前暴露连接异常。
	async onModuleInit() {
		// 如果数据库连不上，会在应用启动期立刻失败，便于快速发现问题。
		await this.$connect();
	}

	// 模块销毁时断开连接，避免测试或热重载残留连接。
	async onModuleDestroy() {
		// 主动断开连接可以避免“僵尸连接”占用数据库连接池。
		await this.$disconnect();
	}
}
