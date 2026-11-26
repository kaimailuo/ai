import { z } from 'zod';

export const cliToolSchema = z.enum(['codex', 'claude']);
export const toolSchema = z.enum(['codex', 'claude', 'claudeDesktop']);
export const idSchema = z.string().uuid();
export const providerSchema = z.object({
  id: idSchema.optional(),
  name: z.string().trim().min(1, '请填写服务商名称').max(60),
  baseUrl: z.string().trim().url('请输入完整的服务地址').max(2048).refine((value) => {
    const url = new URL(value);
    return !url.username && !url.password && !url.search && !url.hash && (url.protocol === 'https:' || (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)));
  }, '使用 HTTPS 地址；本机服务可以使用 HTTP，地址不能带用户名、密码或查询参数'),
  models: z.object({ codex: z.string().trim().max(120), claude: z.string().trim().max(120), claudeDesktop: z.string().trim().max(120).optional() }),
  targets: z.array(toolSchema).min(1, '至少选择一个工具').max(3),
  anthropicAuth: z.enum(['bearer', 'x-api-key']).optional(),
  apiKey: z.string().trim().max(4096).optional(),
}).superRefine((value, context) => {
  for (const target of value.targets) if (!(value.models[target] || (target === 'claudeDesktop' ? value.models.claude : ''))) context.addIssue({ code: z.ZodIssueCode.custom, message: `请填写 ${target === 'codex' ? 'Codex' : target === 'claudeDesktop' ? 'Claude Desktop' : 'Claude Code'} 模型`, path: ['models', target] });
  if (value.apiKey && /[\r\n\x00]/.test(value.apiKey)) context.addIssue({ code: z.ZodIssueCode.custom, message: 'Key 中不能包含换行或空字符', path: ['apiKey'] });
});
export const settingsSchema = z.object({ codexHome: z.string().trim().min(1).max(4096), claudeHome: z.string().trim().min(1).max(4096), claudeDesktopHome: z.string().trim().min(1).max(4096).optional(), claudeDesktopOfficialHome: z.string().trim().min(1).max(4096).optional(), claudeDesktopAppPath: z.string().trim().max(4096).optional() });
export const accountNameSchema = z.string().trim().min(1, '请填写账号备注').max(80);
