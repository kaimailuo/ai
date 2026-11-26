import {
	type BatchCompleteTodosResponse,
	type TodoItem,
	type TodoListResponse,
	type TodoStatsResponse,
} from "@fullstack/shared";
import {
	Body,
	Controller,
	Delete,
	Get,
	HttpCode,
	HttpStatus,
	Param,
	ParseIntPipe,
	Patch,
	Post,
	Query,
	UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from "@nestjs/swagger";

import type { RequestUser } from "../auth/auth.types";
import { CurrentUser } from "../auth/decorators/current-user.decorator";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { BatchCompleteTodosDto } from "./dto/batch-complete-todos.dto";
import { CreateTodoDto } from "./dto/create-todo.dto";
import { QueryTodosDto } from "./dto/query-todos.dto";
import { UpdateTodoDto } from "./dto/update-todo.dto";
import { TodosService } from "./todos.service";

@ApiTags("Todos")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller("todos")
export class TodosController {
	/**
	 * 目标：提供 Todo 领域所有 HTTP 路由入口。
	 * 输入：用户身份信息（request.user）与路由参数。
	 * 关键步骤：守卫鉴权 -> DTO 校验 -> 调用 service。
	 * 安全点：类级别挂 JwtAuthGuard，确保所有路由默认需要登录。
	 * 常见坑：部分路由忘记加鉴权装饰器，导致匿名可访问。
	 */
	constructor(private readonly todosService: TodosService) {}

	/**
	 * 目标：创建当前用户的新任务。
	 * 输入：CurrentUser + CreateTodoDto。
	 * 关键步骤：读取 user.id -> 调用 service.create。
	 * 安全点：不允许客户端传 userId，归属由后端注入。
	 * 常见坑：创建接口从 body 接收 userId，形成越权风险。
	 */
	@Post()
	@ApiOperation({ summary: "创建任务" })
	@ApiOkResponse({ description: "返回创建后的任务" })
	create(@CurrentUser() user: RequestUser, @Body() dto: CreateTodoDto): Promise<TodoItem> {
		return this.todosService.create(user.id, dto);
	}

	/**
	 * 目标：分页查询任务列表并支持筛选。
	 * 输入：CurrentUser + QueryTodosDto。
	 * 关键步骤：DTO 结构化 query 参数 -> service.findMany。
	 * 安全点：服务端仍会按 user.id 做最终数据隔离。
	 * 常见坑：仅靠前端筛选用户数据，不做后端隔离。
	 */
	@Get()
	@ApiOperation({ summary: "分页查询任务" })
	list(@CurrentUser() user: RequestUser, @Query() query: QueryTodosDto): Promise<TodoListResponse> {
		return this.todosService.findMany(user.id, query);
	}

	/**
	 * 目标：返回仪表盘统计数据。
	 * 输入：CurrentUser。
	 * 关键步骤：service.stats 聚合总数/完成/待办/逾期。
	 * 安全点：统计口径统一由后端定义。
	 * 常见坑：前端自行统计导致不同端口径不一致。
	 */
	@Get("stats")
	@ApiOperation({ summary: "获取任务统计" })
	stats(@CurrentUser() user: RequestUser): Promise<TodoStatsResponse> {
		return this.todosService.stats(user.id);
	}

	/**
	 * 目标：获取单个任务详情。
	 * 输入：CurrentUser + :id。
	 * 关键步骤：ParseIntPipe 转换 id -> service.findOne。
	 * 安全点：service 会按 userId + id 联合查询，避免越权读取。
	 * 常见坑：直接按 id 查询后返回，忘记做用户隔离。
	 */
	@Get(":id")
	@ApiOperation({ summary: "获取任务详情" })
	findOne(
		@CurrentUser() user: RequestUser,
		@Param("id", ParseIntPipe) id: number,
	): Promise<TodoItem> {
		return this.todosService.findOne(user.id, id);
	}

	/**
	 * 目标：批量把多条任务标记为已完成。
	 * 输入：CurrentUser + BatchCompleteTodosDto(ids[])。
	 * 关键步骤：DTO 校验 ids -> service.batchComplete 执行批量更新。
	 * 安全点：service 会校验所有 id 都属于当前用户，避免越权批量修改。
	 * 常见坑：把 `batch-complete` 放在 `:id` 路由后面，导致被当成 id 触发 400。
	 */
	@Patch("batch-complete")
	@ApiOperation({ summary: "批量完成任务" })
	batchComplete(
		@CurrentUser() user: RequestUser,
		@Body() dto: BatchCompleteTodosDto,
	): Promise<BatchCompleteTodosResponse> {
		return this.todosService.batchComplete(user.id, dto);
	}

	/**
	 * 目标：按 id 更新任务部分字段。
	 * 输入：CurrentUser + :id + UpdateTodoDto。
	 * 关键步骤：ParseIntPipe 转换 id -> service.update。
	 * 安全点：id 非数字时会自动返回 400，不会进入业务层。
	 * 常见坑：把字符串 id 直接传 service，导致隐式类型问题。
	 */
	@Patch(":id")
	@ApiOperation({ summary: "更新任务" })
	update(
		@CurrentUser() user: RequestUser,
		@Param("id", ParseIntPipe) id: number,
		@Body() dto: UpdateTodoDto,
	): Promise<TodoItem> {
		return this.todosService.update(user.id, id, dto);
	}

	/**
	 * 目标：删除当前用户的一条任务。
	 * 输入：CurrentUser + :id。
	 * 关键步骤：ParseIntPipe -> service.remove。
	 * 安全点：实际删除前由 service 做所有权校验。
	 * 常见坑：删除后不返回统一结构，前端难以复用响应处理。
	 */
	@Delete(":id")
	@HttpCode(HttpStatus.OK)
	@ApiOperation({ summary: "删除任务" })
	remove(
		@CurrentUser() user: RequestUser,
		@Param("id", ParseIntPipe) id: number,
	): Promise<{ success: true }> {
		return this.todosService.remove(user.id, id);
	}
}
