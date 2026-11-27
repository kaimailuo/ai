# 腾讯云 Sub2API 独立部署

目标：`43.156.50.150`，Ubuntu 24.04，2 核 / 4 GB。用于个人或内部小团队，保留已有股票面板（3018）和 Hermes。

## 当前状态（2026-11-26）

- 2026-11-26 将 HTTPS Nginx 请求体上限由 `32m` 调整为 `64m`，正式配置、服务器模板与本地模板已同步；配置校验和平滑重载成功，正常 TLS 校验下 `/health` 返回 200，未发送模型请求。变更前配置保存在服务器 `/opt/modeldock-sub2api/nginx-body-size-64m-20261126T020718Z/`。

- 已保留配置完成 **Sub2API 0.2.23 → 0.2.25** 升级，仅替换应用镜像，其他组件版本与资源限制不变；HTTPS 请求体上限保持 `64m`。
- 先在断网副本演练，再维护切换；没有新增或修改数据库迁移，迁移记录保持 305 条。18 类业务数据原有字段摘要一致，包括余额、Key、上游配置、分组、历史用量与系统设置；不比较后台更新时间戳。
- 后台版本为 0.2.25，HTTPS 登录、管理接口与健康检查正常；现有 5 个上游账号、3 个分组。账号启停、模型映射、分组策略均保持原样。
- 本次回退材料独立保存在服务器 `/opt/modeldock-sub2api/upgrade-0.2.25-20261126/rollback/`，不受日常七天备份轮转影响；演练容器、网络、数据副本及临时凭据已清理。此前升级材料未删除。
- 本轮未发送真实推理请求，未启用支付或公开注册。原股票面板未重启，Hermes 进程仍在。
- 详细验收及回退限制见 [0.2.25 升级记录](升级记录-0.2.25.md)；此前记录见 [0.2.23](升级记录-0.2.23.md)、[0.2.21](升级记录-0.2.21.md)。以下为初次部署的历史记录，不代表当前尚未添加上游。

## 初次部署记录（2026-10-14）

- SSH `ubuntu@43.156.50.150` 登录成功，已有 Docker/Compose，账号具备必要 sudo 权限。
- 新目录 `/opt/modeldock-sub2api` 已创建，未覆盖原有目录。
- `.env` 与 `admin-access.json` 已仅在服务器生成，权限为 600，凭据未打印到会话或保存在此源码目录。
- Compose 已通过 `config -q`。所有镜像使用固定摘要；Sub2API 对应 0.2.16。
- 用户放行公网 80/443 后，Let’s Encrypt staging 与正式 IP 证书均签发成功。
- 访问地址：`https://43.156.50.150`；后台登录入口：`https://43.156.50.150/login`。
- Sub2API、PostgreSQL 和 Redis 均已启动并通过健康检查，Nginx 已加载正式证书。HTTP 首页返回 301 跳转 HTTPS，ACME 路径仍可用于续证。
- 管理员登录与 HTTPS 同源登录 API 均已验证；浏览器首页和登录表单加载正常，无注册入口。
- 用户完整阅读并明确授权提交 `v2026.06.10` 管理员合规确认后，已通过原生 API 记录确认，未绕过合规门槛。
- 公开注册、支付均已关闭，新用户默认并发为 2，公开 API 根地址设置为 `https://43.156.50.150`。
- 续证与每日备份 timer 已启用，脚本检查、首次备份与手动续证检查成功；短期证书续期 dry-run 通过。
- 首次手动续证与 dry-run 并行时触发 Certbot 的锁保护；等待 dry-run 结束后串行重试，服务状态已恢复 success。以后手动验证需串行或使用同一 `flock` 锁。
- 备份 SHA-256 校验通过；在独立新建的临时数据库完成实际恢复，101 张 public 表、1 个用户、0 个上游账号，随后仅删除此次临时库，未改动运行中的数据库。
- 原有 `TickFlow_Stock_Panel` 仍保持约三个月运行时长，未重启或覆盖；没有操作 Hermes 进程。
- **尚未添加上游账号、分组或用户 Key，不能据此宣称真实模型调用已验证。**

## 需要控制台放行的端口

在腾讯云轻量应用服务器的实例防火墙中新增 TCP 80、443，IPv4 来源为 `0.0.0.0/0`。若实际使用 CVM，则检查对应安全组。

- 保留现有 SSH 22 和业务 3018 规则，不重置或替换规则。
- 不开放 18080、5432、6379。应用 18080 只绑定服务器本机，数据库和 Redis 不映射公网端口。
- 80 端口仅用于 ACME 校验；上线后其他 HTTP 请求转到 HTTPS，不允许明文登录。
- 入站规则由用户在控制台放行；本次未登录腾讯云账号、未修改其他安全组规则。

## HTTPS IP 方案

Let’s Encrypt 已公开支持 IP 证书，使用 `shortlived` 配置，证书约 160 小时有效。Certbot 5.4 支持以 webroot 为 IP 校验，已通过官方文档核对。不能用自签名或忽略 TLS 校验代替正式证书。

首次先请求 staging 证书，确认网络与挑战路径；正式请求不带 `--staging`，使用默认证书目录。staging 目录独立，不可将其证书提供给公网用户。

```bash
# 在服务器上执行，不会公开应用端口。
sudo docker compose --env-file /opt/modeldock-sub2api/.env \
  -f /opt/modeldock-sub2api/compose.yaml run --rm --no-deps certbot \
  certonly --staging --required-profile shortlived --webroot \
  --webroot-path /var/www/acme --ip-address 43.156.50.150 \
  --cert-name 43.156.50.150 --agree-tos \
  --register-unsafely-without-email --non-interactive \
  --config-dir /etc/letsencrypt/staging \
  --work-dir /tmp/acme-work --logs-dir /tmp/acme-logs
```

未提供通知邮箱，初次 ACME 注册采用无邮箱模式。正式证书的 IP SAN 为 `43.156.50.150`，签发者为 Let’s Encrypt YE1；当前证书有效期截至 2026-10-21 00:26:27 UTC。证书会自动续期，此日期不是固定服务到期日。尚未配置邮件或外部故障告警，后续应补充监控。

## 本次执行顺序

1. 确认公网 80 与 443 入站规则，不改动其他规则。
2. 重跑 staging 校验，通过后签发正式 IP 证书。
3. 启动 PostgreSQL、Redis、Sub2API，仅在本机 18080 访问并确认健康。
4. 使用服务器本机的管理员凭据关闭公开注册，验证用户设置；凭据只在内存使用，不输出密码或 JWT。
5. 将 `nginx-https.conf` 部署为 `nginx/default.conf`，验证 Nginx 配置，再加载 TLS；`proxy-common.inc` 同步到 nginx 目录。
6. 安装续证与备份 systemd timer：每十二小时检查续证，成功后检验并重新加载 Nginx；每日做 PostgreSQL 逻辑备份和私有配置备份，保留近期文件。
7. 验证公网证书链和 IP SAN、页面、注册关闭、无 Key 的网关请求被拒绝、数据库端口未暴露，确认旧股票面板仍运行。
8. 用户在后台添加获授权的上游、分组与用户 Key，再进行 ModelDock 接入；真实收费推理需另行确认。

初次部署时前七项已完成；此后用户已配置上游并反馈 Codex 接通，完整协议验收边界见后文。

## 登录与客户端接入

初始管理员邮箱与随机密码只保存在服务器 `/opt/modeldock-sub2api/admin-access.json`，没有打印到 AI 会话。用户可以在自己的终端通过 SSH 私下读取：

```bash
ssh ubuntu@43.156.50.150 'cat /opt/modeldock-sub2api/admin-access.json'
```

不要把输出贴回聊天或提交仓库。登录后应修改初始密码，并根据需要配置二次验证。该文件是初始凭据记录，后台修改密码后不会自动同步更新。

在后台添加上游并建立对应分组，再签发用户级 API Key。ModelDock 使用：

```text
服务地址：https://43.156.50.150
API Key：后台签发的用户级 Key（不是管理员密码或 JWT）
模型：该 Key 所属分组实际允许的模型
```

建议先分别配置 Codex 与 Claude 的分组和 Key。ModelDock 的输入校验已确认接受此 HTTPS IP 地址；连接测试只请求模型列表，流式推理和工具调用仍需后续验证。

## 已验证的安全与运维项

- 普通系统信任库验证公网 HTTPS 成功，未使用 `-k` 或跳过证书验证；证书包含正确 IP SAN。
- `/health` 返回正常，首页 200，HTTP 首页 301；无 Key 请求 `/v1/models` 返回 401。
- 本机 18080 只绑定 `127.0.0.1`；5432、6379 没有宿主机监听或公网映射。
- `.env`、初始管理员凭据与生成备份均为 600 权限；凭据与 JWT 未打印。
- Nginx 关闭响应缓冲、支持 WebSocket、保留带下划线的 Codex 头；来源头由代理覆写，日志不记录查询参数或鉴权头。
- `modeldock-sub2api-renew.timer` 按上海时间每天 00:00/12:00 检查，随机延迟最多 15 分钟；成功后校验并重新加载 Nginx。
- `modeldock-sub2api-backup.timer` 按上海时间每天 04:15 备份，随机延迟最多 15 分钟；使用 PostgreSQL 逻辑备份与私有配置归档，生成校验清单，近期备份保留约七天。
- 空载时新增四容器总内存约 130 MiB，服务器 available 约 2.2 GiB；这是空载观察，不是高并发容量承诺。

查看运维状态（不会打印凭据）：

```bash
ssh ubuntu@43.156.50.150 'sudo systemctl list-timers "modeldock-sub2api-*.timer" --no-pager'
ssh ubuntu@43.156.50.150 'sudo systemctl show modeldock-sub2api-renew.service modeldock-sub2api-backup.service -p Result -p ExecMainStatus'
```

手动续证测试须与常规续证互斥，不要同时运行两个 Certbot：

```bash
ssh ubuntu@43.156.50.150 'sudo flock /run/modeldock-sub2api-renew.lock docker compose --env-file /opt/modeldock-sub2api/.env -f /opt/modeldock-sub2api/compose.yaml run --rm --no-deps certbot renew --dry-run --no-random-sleep-on-renew'
```

## 运维约定

- `compose.yaml` 设置内存/CPU 上限和 Docker 日志轮转，是小规模起步配置，不保证高并发。
- 数据、数据库、Redis、证书和备份都在独立部署目录；禁止删除该目录或执行带 `-v` 的停服务命令，除非另行明确授权。
- 管理员凭据在服务器 `admin-access.json` 中，可由拥有权限的用户通过 SSH 私下读取；不要粘贴到聊天或提交到仓库。
- 配置备份含数据库密码、JWT、证书私钥和管理员凭据，权限必须严格限制，不是可公开文件。
- 本机备份不能防止整机或云盘损毁，需另行配置加密的异机备份，并验证恢复。
- 升级需先备份并检查兼容性，不自动更新 Docker 摘要，不升级已有其他应用。
- 初次部署时未配置上游；截至 2026-10-15 已有用户添加的两个 OpenAI OAuth 上游，但部署健康和 active 状态不等于推理已验证。

## 2026-10-15 接入验收

经单独授权，使用限额 0.1 美元、一小时有效期的临时用户 Key，在打包后的 ModelDock 0.4.0 上执行两轮隔离验收。`gpt-5.4-mini` 与 `gpt-5.4` 均在第一步返回 HTTP 400，网关判断为上游订阅／模型权限不匹配；其余流式和工具阶段未执行。实际共两次网关推理请求，网关内部可能尝试多个上游。测试 Key 对应成功用量记录为零，不能据此保证上游零消耗。

临时 Key 已禁用、临时用户已停用，禁用 Key 请求模型列表返回 401；已有用户和上游配置未修改。服务器 `/opt/modeldock-sub2api/acceptance-20261015.json` 保留脱敏账本，不再保留测试 Key 或用户密码。后续应先确认上游实际模型权限，再单独授权验收，勿根据模型列表盲试。详见 [0.4.0 验证记录](../../docs/验证记录-0.4.0.md)。

参考：[IP 证书公开可用](https://letsencrypt.org/2026/01/15/6day-and-ip-general-availability/) · [Certbot IP 证书说明](https://letsencrypt.org/2026/03/11/shorter-certs-certbot/) · [Sub2API 0.2.25](https://github.com/Wei-Shaw/sub2api/releases/tag/v0.2.25)。
