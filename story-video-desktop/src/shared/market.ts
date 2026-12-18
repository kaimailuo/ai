import { z } from 'zod';
import { promptTemplateSchema, type PromptTemplate, type VisualLibrary } from './visual-library';

export const marketCategorySchema = z.enum(['故事解说', '知识解说', '音乐 MV', '双人播客']);

export const marketItemSchema = z.object({
  id: z.string().min(1).max(80),
  title: z.string().trim().min(1).max(80),
  creator: z.string().trim().min(1).max(80),
  category: marketCategorySchema,
  description: z.string().max(500),
  tags: z.array(z.string().trim().min(1).max(40)).max(8),
  prompt: z.string().max(1400),
  license: z.string().trim().min(1).max(160),
}).strict();

export type MarketItem = z.infer<typeof marketItemSchema>;

/**
 * 本地目录只用于验证创作市场的浏览、筛选、预览和添加交互。
 * 条目是固定响应，不代表联网市场、作者账户或购买结果。
 */
export const localMarketCatalog: readonly MarketItem[] = [
  {
    id: 'local-cinematic-night-port', title: '电影感夜港', creator: '映序本地样例', category: '故事解说',
    description: '低饱和夜景、远景建立和克制的光影变化，适合故事开场和情绪转折。',
    tags: ['电影感', '夜景', '叙事'], prompt: '电影感夜港，低饱和蓝灰色调，远景建立关系，柔和轮廓光，细腻胶片颗粒，真实空间层次，避免文字和水印。', license: '本地样例，可在当前项目内使用',
  },
  {
    id: 'local-morning-documentary', title: '晨港纪实', creator: '映序本地样例', category: '故事解说',
    description: '自然光和手持纪实感，保留生活细节，适合人物经历和城市观察。',
    tags: ['纪实', '自然光', '生活'], prompt: '晨港纪实画面，自然晨光，轻微手持感，真实人物与环境细节，柔和暖色，层次清晰，避免文字和水印。', license: '本地样例，可在当前项目内使用',
  },
  {
    id: 'local-knowledge-card', title: '知识卡片清晰版', creator: '映序本地样例', category: '知识解说',
    description: '主体明确、背景干净、留出字幕安全区，适合知识点和步骤讲解。',
    tags: ['知识', '清晰', '字幕安全区'], prompt: '知识讲解配图，主体居中偏上，背景简洁，信息层次清楚，底部和两侧留出字幕安全区，柔和均匀光线，避免文字和水印。', license: '本地样例，可在当前项目内使用',
  },
  {
    id: 'local-lyric-neon', title: '霓虹歌词 MV', creator: '映序本地样例', category: '音乐 MV',
    description: '霓虹色块和节拍感构图，保留歌词与运镜的视觉空间。',
    tags: ['MV', '霓虹', '节拍'], prompt: '霓虹歌词 MV 画面，深色背景与高饱和色块，节拍感构图，主体清楚，预留字幕安全区，避免文字和水印。', license: '本地样例，可在当前项目内使用',
  },
  {
    id: 'local-podcast-studio', title: '双人播客工作室', creator: '映序本地样例', category: '双人播客',
    description: '双人物关系清晰，背景简洁，适合主持人与嘉宾的对话镜头。',
    tags: ['播客', '双人', '对话'], prompt: '双人播客工作室，两位人物关系清晰，温暖室内光，麦克风和桌面细节自然，背景简洁，预留字幕安全区，避免文字和水印。', license: '本地样例，可在当前项目内使用',
  },
];

export function searchMarketCatalog(query: string, category: MarketItem['category'] | '全部' = '全部'): MarketItem[] {
  const normalized = query.trim().toLocaleLowerCase();
  return localMarketCatalog.filter((item) => {
    if (category !== '全部' && item.category !== category) return false;
    if (!normalized) return true;
    return [item.title, item.creator, item.description, item.category, ...item.tags].some((value) => value.toLocaleLowerCase().includes(normalized));
  });
}

export function marketItemToPromptTemplate(item: MarketItem): PromptTemplate {
  const parsed = marketItemSchema.parse(item);
  return promptTemplateSchema.parse({ id: crypto.randomUUID(), revision: 1, name: parsed.title, prompt: parsed.prompt });
}

export function addMarketTemplate(library: VisualLibrary | undefined, item: MarketItem): VisualLibrary {
  const current = library ?? { characters: [], templates: [] };
  if (current.templates.length >= 30) throw new Error('提示词模板最多保存 30 个。');
  const template = marketItemToPromptTemplate(item);
  return { characters: current.characters, templates: [...current.templates, template] };
}
