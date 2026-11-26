import type { ProviderModels, ToolId } from './types';

export const toolLabels: Record<ToolId, string> = { codex: 'Codex CLI', claude: 'Claude Code', claudeDesktop: 'Claude Desktop' };
export function modelFor(models: ProviderModels, tool: ToolId): string { return models[tool] || (tool === 'claudeDesktop' ? models.claude : '') || ''; }
