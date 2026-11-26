import "dotenv/config";

import { PrismaClient, Role } from "@prisma/client";
import * as bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
	// 初始化管理员账号，确保首次启动即可验证 RBAC 与受保护路由。
	const adminEmail = process.env.ADMIN_EMAIL ?? "admin@example.com";
	const adminPassword = process.env.ADMIN_PASSWORD ?? "Admin@123456";
	const saltRounds = Number(process.env.BCRYPT_SALT_ROUNDS ?? "10");

	// 先检查是否已存在同邮箱管理员，避免重复插入。
	const existing = await prisma.user.findUnique({
		where: { email: adminEmail },
	});

	if (existing) {
		// 存在就直接结束，保证 seed 可重复执行（幂等）。
		return;
	}

	// seed 数据也要走 hash，避免把明文密码写进数据库。
	const passwordHash = await bcrypt.hash(adminPassword, saltRounds);

	// 创建默认管理员，用于本地快速验证权限能力。
	await prisma.user.create({
		data: {
			email: adminEmail,
			name: "System Admin",
			role: Role.ADMIN,
			passwordHash,
		},
	});
}

main()
	.catch((error) => {
		// seed 失败时输出错误并以非 0 退出，便于 CI 感知失败。
		console.error(error);
		process.exit(1);
	})
	.finally(async () => {
		// 无论成功失败都释放 Prisma 连接。
		await prisma.$disconnect();
	});
