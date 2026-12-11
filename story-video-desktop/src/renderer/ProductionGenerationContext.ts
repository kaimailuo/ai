import { createContext, useContext, useEffect, useRef } from 'react';
import type { ProductionGenerationController, ProductionGenerationHandler, ProductionGenerator } from '../shared/production-generation';

export const ProductionGenerationContext = createContext<ProductionGenerationController | null>(null);

/** 注册最新闭包；挂载及配置读取均不会调用生成。 */
export function useProductionGenerator(kind: ProductionGenerator, handler: ProductionGenerationHandler): void {
  const controller = useContext(ProductionGenerationContext);
  const latest = useRef(handler); latest.current = handler;
  useEffect(() => controller?.register(kind, () => latest.current), [controller, kind]);
  useEffect(() => { controller?.refresh(); }, [controller, handler.project, handler.pendingCandidates]);
}
