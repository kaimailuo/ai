import { planText } from './text-plan';
import { directSceneTexts } from './direct-scenes';
import { productionInputSchema, type ProductionInput } from './production';

export interface UsageCountRange {
  minimum: number;
  maximum: number | null;
}

export interface ProductionUsageEstimate {
  textRequests: UsageCountRange;
  imageRequests: UsageCountRange;
  speechRequests: UsageCountRange;
  sceneCount: UsageCountRange;
  basis: string[];
}

function exact(value: number): UsageCountRange {
  return { minimum: value, maximum: value };
}

function range(minimum: number, maximum: number | null): UsageCountRange {
  return { minimum, maximum };
}

/**
 * 只根据本地计划计算调用量范围，不读取模型配置、不访问网络，也不代表供应商账单。
 * 改写后的正文和 AI 分镜数量只有在采用结果后才可确定，因此保留上界未知或有界范围。
 */
export function estimateProductionUsage(raw: ProductionInput): ProductionUsageEstimate {
  const input = productionInputSchema.parse(raw);
  const direct = input.setup.executionMode === 'direct';
  const generateImages = (input.setup.materialSource ?? 'ai') === 'ai';
  const rewrite = !direct && input.setup.textMode === 'rewrite';
  const rewriteRequests = rewrite ? planText(input.script, 'rewrite').length : 0;
  const storyboardRequests = direct || rewrite ? 0 : planText(input.script, 'storyboard').length;
  const scenes = direct ? exact(directSceneTexts(input.script).length) : rewrite ? range(1, 100) : range(storyboardRequests, 100);
  const preview = input.setup.executionMode === 'auto' && input.setup.previewScript;
  const textRequests = rewrite ? range(rewriteRequests, null) : range(storyboardRequests, storyboardRequests + (preview ? 1 : 0));
  const speechRequests = input.narrationMode === 'scenes' ? scenes : exact(0);
  const basis = [
    ...(preview ? ['文案预审可人工完成，使用 AI 审核会增加一次全文请求。'] : []),
    direct ? '按空行分镜，单镜超过 180 个字符时续分。' : rewrite ? '改写后的分镜数量要在明确采用改写结果后才能确定。' : 'AI 分镜每个文本分段至少对应一次请求，实际镜数仍需采用结果后核对。',
    input.narrationMode === 'scenes' ? '按镜配音按最终分镜数估算。' : '全片配音使用已有音频，不计配音模型请求。',
    generateImages ? '图片请求按最终缺图镜头估算，已有图片会在实际批次中跳过。' : '当前画面来源由你手动选择，计划不提交生图请求。',
  ];
  return { textRequests, imageRequests: generateImages ? scenes : exact(0), speechRequests, sceneCount: scenes, basis };
}

