import { ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { NestFactory } from "@nestjs/core";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";

import { AppModule } from "./app.module";

async function bootstrap() {
	/**
	 * 这里是后端应用的“总装配入口”。
	 *
	 * 为什么把大部分全局能力都放在这里？
	 * 1) 统一：全局前缀、参数校验、CORS、Swagger 只配置一次，所有模块自动生效。
	 * 2) 可维护：新人排查“为什么某个接口行为不同”时，只需先看 main.ts。
	 * 3) 可扩展：以后要加全局拦截器、过滤器、日志插件，也在这里集中挂载。
	 */
	const app = await NestFactory.create(AppModule);
	const configService = app.get(ConfigService);

	// 从环境配置中读取运行参数，提供默认值用于本地开发。
	const apiPrefix = configService.get<string>("API_PREFIX", "api");
	const port = configService.get<number>("PORT", 3000);
	const corsOrigin = configService.get<string>("CORS_ORIGIN", "http://localhost:5173");

	// 统一 API 前缀（例如 /api），方便未来做版本化（如 /api/v1）。
	app.setGlobalPrefix(apiPrefix);
	// CORS 允许前端开发服务器访问后端接口。
	app.enableCors({ origin: corsOrigin, credentials: false });
	/**
	 * ValidationPipe 是 Nest 最关键的输入防线之一：
	 * - whitelist: 自动去掉 DTO 中未声明字段，防止“脏字段”混入。
	 * - transform: 自动把 query/body 按 DTO 类型转换（如字符串转数字）。
	 * - forbidNonWhitelisted: 发现非法字段直接报错，帮助前后端尽早发现契约问题。
	 */
	app.useGlobalPipes(
		new ValidationPipe({
			whitelist: true,
			transform: true,
			transformOptions: { enableImplicitConversion: true },
			forbidNonWhitelisted: true,
		}),
	);

	// Swagger 文档用于团队协作和接口自测，前后端联调效率会显著提升。
	const swaggerConfig = new DocumentBuilder()
		.setTitle("Fullstack Starter API")
		.setDescription("NestJS + MySQL + Redis + JWT auth")
		.setVersion("1.0.0")
		.addBearerAuth()
		.build();
	const document = SwaggerModule.createDocument(app, swaggerConfig);
	SwaggerModule.setup(`${apiPrefix}/docs`, app, document);

	// 最后才监听端口，确保上面的全局配置都已生效。
	await app.listen(port);
}

void bootstrap();
