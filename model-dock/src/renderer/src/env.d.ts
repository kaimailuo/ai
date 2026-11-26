import type { Bridge } from '../../shared/types';

declare global { interface Window { modelDock?: Bridge } }
export {};
