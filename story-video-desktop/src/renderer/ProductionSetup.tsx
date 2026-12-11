import { useEffect, useRef, useState } from 'react';
import type { AISettingsView } from '../shared/ai';
import { imageSizes } from '../shared/images';
import type { Project } from '../shared/project';
import { planProduction, productionInput, productionInputSchema, productionStepLabels, type ProductionInput } from '../shared/production';

interface Props {
  project: Project;
  onClose(): void;
  onConfirm(input: ProductionInput): void;
}
const modelLabels = ['文本', '图片', '配音'] as const;

export default function ProductionSetup({ project, onClose, onConfirm }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [input, setInput] = useState<ProductionInput>(() => productionInput(project));
  const [planning, setPlanning] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const [models, setModels] = useState<(AISettingsView | null)[] | null>(null);
  const change = (patch: Partial<ProductionInput>) => setInput((old) => ({ ...old, ...patch }));
  const setup = (patch: Partial<ProductionInput['setup']>) => setInput((old) => ({ ...old, setup: { ...old.setup, ...patch } }));

  useEffect(() => {
    const element = dialog.current;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    element?.showModal();
    let disposed = false;
    const api = window.desktop;
    if (!api) setModels([null, null, null]);
    else void Promise.allSettled([
      Promise.resolve().then(() => api.getAISettings()),
      Promise.resolve().then(() => api.getImageSettings()),
      Promise.resolve().then(() => api.getSpeechSettings()),
    ]).then((results) => { if (!disposed) setModels(results.map((result) => result.status === 'fulfilled' ? result.value : null)); });
    return () => { disposed = true; element?.close(); if (opener?.isConnected) opener.focus({ preventScroll: true }); };
  }, []);

  function preview() {
    const parsed = productionInputSchema.safeParse(input);
    if (!parsed.success) { setError(parsed.error.issues[0].message); return; }
    setInput(parsed.data); setError(''); setPlanning(true);
  }
  async function importMusic() {
    if (working) return;
    if (!window.desktop) { setError('浏览器预览不能导入音频，请在桌面客户端操作。'); return; }
    setWorking(true); setError('');
    try { const bgmPath = await window.desktop.importAudio(); if (bgmPath) change({ bgmPath }); }
    catch { setError('音乐导入未完成，原选择未改变。'); }
    finally { setWorking(false); }
  }

  return <dialog ref={dialog} className="model-dialog production-dialog" aria-labelledby="production-title" onCancel={(event) => { event.preventDefault(); if (!working) onClose(); }}>
    <div className="panel-heading"><h2 id="production-title">{planning ? '制作执行计划' : project.production ? '调整制作计划' : '创建制作任务'}</h2><button className="dialog-close" aria-label="关闭制作设置" disabled={working} onClick={onClose}>×</button></div>
    <form onSubmit={(event) => { event.preventDefault(); preview(); }}>
      <p className="model-description">统一设置与本地计划；生成和采用仍在原工具中完成，再逐步确认分镜、图片、配音、字幕与导出预检。确认计划或通过审核不会调用模型，也不代表授权后续生成。</p>
      {!planning ? <fieldset disabled={working}>
        <label>作品名称<input aria-label="制作作品名称" required maxLength={100} value={input.title} onChange={(event) => change({ title: event.target.value })} /></label>
        <div className="form-row"><label>视频类别<select value={input.category} onChange={(event) => change({ category: event.target.value as ProductionInput['category'] })}><option value="story">故事解说</option><option value="novel">小说推文</option><option value="knowledge">知识解说</option></select></label><label>文案处理<select value={input.setup.textMode} onChange={(event) => setup({ textMode: event.target.value as ProductionInput['setup']['textMode'] })}><option value="original">保留原文</option><option value="rewrite">先 AI 改写（仍需手动生成与采用）</option></select></label></div>
        <label>视频文案<textarea aria-label="制作视频文案" required maxLength={30000} rows={5} value={input.script} onChange={(event) => change({ script: event.target.value })} /></label>
        <label>统一画风<textarea maxLength={700} rows={2} placeholder="例如：温暖清晨、写实摄影、柔和自然光" value={input.setup.style} onChange={(event) => setup({ style: event.target.value })} /></label>
        <label>补充要求<textarea aria-label="制作补充要求" maxLength={1000} rows={2} value={input.setup.instructions} onChange={(event) => setup({ instructions: event.target.value })} /></label>
        <div className="form-row"><label>画面比例<select value={input.aspect} onChange={(event) => change({ aspect: event.target.value as ProductionInput['aspect'] })}><option value="portrait">9:16 竖屏</option><option value="landscape">16:9 横屏</option></select></label><label>生图尺寸<select value={input.setup.imageSize} onChange={(event) => setup({ imageSize: event.target.value as ProductionInput['setup']['imageSize'] })}>{imageSizes.map((size) => <option key={size}>{size}</option>)}</select></label></div>
        <p className="field-help">比例用于视频画布，图片仍按画布居中裁切；尺寸必须由服务商支持。统一画风会带入文本 AI 补充要求，不会修改现有绘图提示词。</p>
        <label>配音方式<select value={input.narrationMode} onChange={(event) => change({ narrationMode: event.target.value as ProductionInput['narrationMode'] })}><option value="scenes">按镜 AI 配音</option><option value="global">已导入全片配音</option></select></label>
        {input.narrationMode === 'scenes' ? <div className="form-row"><label>音色标识<input maxLength={200} placeholder="填写服务商提供的 voice 标识，可稍后补齐" value={input.voice} onChange={(event) => change({ voice: event.target.value })} /></label><label>语速<input type="number" required min={0.25} max={4} step={0.05} value={input.speed} onChange={(event) => change({ speed: event.target.valueAsNumber })} /></label></div> : <p className="field-help">全片配音：{project.narrationPath ?? '尚未导入，请稍后到「声音与输出」导入。'}。按镜配音引用保留，但不参与导出。</p>}
        <div className="production-music"><span>背景音乐：{input.bgmPath?.split(/[\\/]/).pop() ?? '不添加'}</span><button type="button" className="button small" onClick={() => void importMusic()}>选择背景音乐</button>{input.bgmPath && <button type="button" className="button small" onClick={() => change({ bgmPath: null })}>不使用背景音乐</button>}</div>
        <label>音乐音量（{Math.round(input.bgmVolume * 100)}%）<input aria-label="制作音乐音量" type="range" min={0} max={1} step={0.01} value={input.bgmVolume} onChange={(event) => change({ bgmVolume: Number(event.target.value) })} /></label>
        <div className="form-row"><label>新分镜默认运镜<select value={input.setup.motion} onChange={(event) => setup({ motion: event.target.value as ProductionInput['setup']['motion'] })}><option value="zoom">缓慢推进</option><option value="still">静态画面</option></select></label><label>输出分辨率<select value={input.resolution} onChange={(event) => change({ resolution: event.target.value as ProductionInput['resolution'] })}><option value="720p">720p · 试片</option><option value="1080p">1080p · 高清</option></select></label></div>
        <div className="form-row"><label>转场<select value={input.transition} onChange={(event) => change({ transition: event.target.value as ProductionInput['transition'] })}><option value="fade">淡入淡出到黑</option><option value="cut">直接切换</option><option value="dissolve">尾帧叠化 · 保持时间轴</option></select></label><label className="production-check"><input type="checkbox" checked={input.captions} onChange={(event) => change({ captions: event.target.checked })} />烧录字幕</label></div>
      </fieldset> : <section aria-label="本地制作计划" className="production-plan">
        <h3>{input.title}</h3><p>{input.aspect === 'portrait' ? '9:16 竖屏' : '16:9 横屏'} · {input.resolution} · {input.narrationMode === 'scenes' ? `按镜配音 · ${input.voice || '音色待填写'} · ${input.speed} 倍速` : '导入全片配音'}</p>
        <ol>{planProduction(input).map((row) => <li key={row.step}><strong>{productionStepLabels[row.step]} · {row.requests === null ? '调用上限待确认' : `最多 ${row.requests} 次模型请求`}</strong><p>{row.detail}</p></li>)}</ol>
        <div className="production-models"><h3>当前模型配置（只读，不测试连接）</h3>{modelLabels.map((label, index) => <p key={label}><strong>{label}：</strong>{!models ? '读取中……' : models[index] ? `${models[index]!.settings.model || '未填写模型'} · ${models[index]!.settings.baseUrl || '未填写地址'} · ${models[index]!.hasKey && models[index]!.encryptionAvailable ? '已配置，尚未验证可用性' : '配置未就绪'}` : '无法读取；请稍后在模型设置中检查'}</p>)}</div>
        <p className="field-help">配置未就绪不妨碍保存本地计划，但不能据此生成。当前设置摘要不写入项目；每次实际生成仍需核对当时的模型和调用范围。费用未知，超时／取消不保证服务端停止计费。</p>
        <p className="field-help">确认会更新本项目的文案、声音及输出设置，并带入文本补充要求和生图尺寸；不会替换分镜或删除素材。现有长文计划、短文候选可能因文案／要求变化失效，需人工复核；导出配音模式切换会使字幕依据变化。此计划不是素材清单，也不是成片质量验收。</p>
      </section>}
      {error && <div className="ai-error" role="alert">{error}</div>}
      <div className="model-dialog-actions">{planning ? <><button type="button" className="button" onClick={(event) => { event.preventDefault(); setPlanning(false); }}>返回修改设置</button><button type="button" className="button primary" onClick={() => {
        try { onConfirm(input); } catch { setError('计划未应用，请关闭并重新打开制作设置后确认；原项目未被替换。'); }
      }}>确认计划并进入手动工作台</button></> : <button className="button primary" type="submit" disabled={working}>检查设置并查看计划</button>}</div>
    </form>
  </dialog>;
}
