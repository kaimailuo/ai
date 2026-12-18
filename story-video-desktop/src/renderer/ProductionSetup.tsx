import { useEffect, useRef, useState } from 'react';
import type { AISettingsView } from '../shared/ai';
import { imageSizes } from '../shared/images';
import { directSceneTexts } from '../shared/direct-scenes';
import type { Project } from '../shared/project';
import { narrationBody, type Manuscript } from '../shared/script-desk';
import { materialSources, materialSourceLabels, planProduction, productionInput, productionInputSchema, productionStepLabels, type ProductionInput } from '../shared/production';
import { categoryLabels } from '../shared/categories';
import { estimateProductionUsage, type UsageCountRange } from '../shared/usage-estimate';

interface Props {
  project: Project;
  manuscript?: Manuscript;
  onClose(): void;
  onConfirm(input: ProductionInput): boolean | void;
}
const modelLabels = ['文本', '图片', '配音'] as const;

function countRange(value: UsageCountRange): string {
  return value.maximum === null ? `至少 ${value.minimum} 次，完整数量待确定` : value.minimum === value.maximum ? `${value.minimum} 次` : `${value.minimum}–${value.maximum} 次`;
}

export default function ProductionSetup({ project, manuscript, onClose, onConfirm }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [input, setInput] = useState<ProductionInput>(() => {
    const current = productionInput(project);
    if (!manuscript) return current;
    return { ...current, title: manuscript.title, script: narrationBody(manuscript.text).body,
      setup: { ...current.setup, executionMode: 'semi_auto', textMode: 'original', previewScript: false } };
  });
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
    if (parsed.data.setup.executionMode === 'direct' && directSceneTexts(parsed.data.script).length > 100) {
      setError('按空行分段后超过 100 镜，请缩短文案或分批制作。'); return;
    }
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
      {manuscript && <p className="field-help">已带入「{manuscript.title}」。确认计划后更新本项目，设置中的修改不会改动稿件正文。
        {project.script && project.script !== input.script && '原视频文案会保留在来源或版本中。'}</p>}
      <p className="model-description">统一设置与本地计划；生成和采用仍在原工具中完成，再按计划顺序完成五项审核。确认计划或通过审核不会调用模型，也不代表授权后续生成。</p>
      {!planning ? <fieldset disabled={working}>
        {manuscript && narrationBody(manuscript.text).sections.length > 0 && <p className="field-help">默认只带入口播正文。
          <button type="button" className="text-button" disabled={input.script === manuscript.text} onClick={() => {
            if (input.script === narrationBody(manuscript.text).body || window.confirm('用稿件全文覆盖设置中已编辑的文案？')) change({ script: manuscript.text });
          }}>带入稿件全文</button></p>}
        <label>作品名称<input aria-label="制作作品名称" required maxLength={100} value={input.title} onChange={(event) => change({ title: event.target.value })} /></label>
        <div className="form-row"><label>视频类别<select value={input.category} onChange={(event) => change({ category: event.target.value as ProductionInput['category'] })}>{Object.entries(categoryLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label><label>执行模式<select aria-label="制作执行模式" value={input.setup.executionMode} onChange={(event) => { const executionMode = event.target.value as ProductionInput['setup']['executionMode']; setup({ executionMode, previewScript: executionMode === 'auto', textMode: executionMode === 'auto' ? 'rewrite' : 'original' }); }}><option value="auto">自动编排（候选与审核仍需确认）</option><option value="semi_auto">半自动审核（当前安全模式）</option><option value="direct">直接分句（本地规则）</option></select></label></div>
        {input.setup.executionMode === 'auto' && <label className="production-check"><input type="checkbox" checked={input.setup.previewScript ?? false} onChange={event => setup({ previewScript: event.target.checked })} />先预审文案，可人工核对或选择 AI 审核</label>}
        <p className="field-help">直接分句按空行划分镜头，保留段内换行。自动编排和半自动模式都需要你确认模型请求、采用候选并完成审核。</p>
        <div className="form-row"><label>文案处理<select disabled={input.setup.executionMode === 'direct'} value={input.setup.textMode} onChange={(event) => setup({ textMode: event.target.value as ProductionInput['setup']['textMode'] })}><option value="original">保留原文</option><option value="rewrite">先 AI 改写（仍需手动生成与采用）</option></select></label><span className="field-help">直接分句模式固定保留原文。</span></div>
        <label>视频文案<textarea aria-label="制作视频文案" required maxLength={30000} rows={5} value={input.script} onChange={(event) => change({ script: event.target.value })} /></label>
        <label className="production-check"><input type="checkbox" checked={input.setup.speechFirst ?? false} onChange={(event) => setup({ speechFirst: event.target.checked })} />分镜确认后先配音，再准备画面</label>
        <label>画面素材来源<select aria-label="画面素材来源" value={input.setup.materialSource ?? 'ai'} onChange={(event) => setup({ materialSource: event.target.value as ProductionInput['setup']['materialSource'] })}>
          {materialSources.map(source => <option value={source} key={source}>{materialSourceLabels[source]}</option>)}
        </select></label>
        <label>统一画风<textarea maxLength={700} rows={2} placeholder="例如：温暖清晨、写实摄影、柔和自然光" value={input.setup.style} onChange={(event) => setup({ style: event.target.value })} /></label>
        <label>补充要求<textarea aria-label="制作补充要求" maxLength={1000} rows={2} value={input.setup.instructions} onChange={(event) => setup({ instructions: event.target.value })} /></label>
        <div className="form-row"><label>画面比例<select value={input.aspect} onChange={(event) => change({ aspect: event.target.value as ProductionInput['aspect'] })}><option value="portrait">9:16 竖屏</option><option value="landscape">16:9 横屏</option></select></label><label>生图尺寸<select disabled={(input.setup.materialSource ?? 'ai') !== 'ai'} value={input.setup.imageSize} onChange={(event) => setup({ imageSize: event.target.value as ProductionInput['setup']['imageSize'] })}>{imageSizes.map((size) => <option key={size}>{size}</option>)}</select></label></div>
        <p className="field-help">图片默认居中铺满画布，可在画面预览里调整裁切。统一画风会带入文本 AI 补充要求，不会修改现有绘图提示词。</p>
        <label>配音方式<select value={input.narrationMode} onChange={(event) => change({ narrationMode: event.target.value as ProductionInput['narrationMode'] })}><option value="scenes">按镜 AI 配音</option><option value="global">已导入全片配音</option></select></label>
        {input.narrationMode === 'scenes' ? <div className="form-row"><label>音色标识<input maxLength={200} placeholder="填写服务商提供的 voice 标识，可稍后补齐" value={input.voice} onChange={(event) => change({ voice: event.target.value })} /></label><label>语速<input type="number" required min={0.25} max={4} step={0.05} value={input.speed} onChange={(event) => change({ speed: event.target.valueAsNumber })} /></label></div> : <p className="field-help">全片配音：{project.narrationPath ?? '尚未导入，请稍后到「声音与输出」导入。'}。按镜配音引用保留，但不参与导出。</p>}
        <div className="production-music"><span>背景音乐：{input.bgmPath?.split(/[\\/]/).pop() ?? '不添加'}</span><button type="button" className="button small" onClick={() => void importMusic()}>选择背景音乐</button>{input.bgmPath && <button type="button" className="button small" onClick={() => change({ bgmPath: null })}>不使用背景音乐</button>}</div>
        <label>音乐音量（{Math.round(input.bgmVolume * 100)}%）<input aria-label="制作音乐音量" type="range" min={0} max={1} step={0.01} value={input.bgmVolume} onChange={(event) => change({ bgmVolume: Number(event.target.value) })} /></label>
        <div className="form-row"><label>新分镜默认运镜<select value={input.setup.motion} onChange={(event) => setup({ motion: event.target.value as ProductionInput['setup']['motion'] })}><option value="zoom">缓慢推进</option><option value="still">静态画面</option></select></label><label>输出分辨率<select value={input.resolution} onChange={(event) => change({ resolution: event.target.value as ProductionInput['resolution'] })}><option value="720p">720p · 试片</option><option value="1080p">1080p · 高清</option></select></label></div>
        <div className="form-row"><label>转场<select value={input.transition} onChange={(event) => change({ transition: event.target.value as ProductionInput['transition'] })}><option value="fade">淡入淡出到黑</option><option value="cut">直接切换</option><option value="dissolve">尾帧叠化 · 保持时间轴</option></select></label><label className="production-check"><input type="checkbox" checked={input.captions} onChange={(event) => change({ captions: event.target.checked })} />烧录字幕</label></div>
      </fieldset> : <section aria-label="本地制作计划" className="production-plan">
        <h3>{input.title}</h3><p>{input.aspect === 'portrait' ? '9:16 竖屏' : '16:9 横屏'} · {input.resolution} · {input.setup.executionMode === 'auto' ? '自动编排' : input.setup.executionMode === 'direct' ? '直接分句' : '半自动审核'} · {input.narrationMode === 'scenes' ? `按镜配音 · ${input.voice || '音色待填写'} · ${input.speed} 倍速` : '导入全片配音'}</p>
        {input.setup.executionMode === 'direct' && <details>
          <summary>预览空行分镜（{directSceneTexts(input.script).length} 镜）</summary>
          <ol className="scene-plan-comparison">{directSceneTexts(input.script).map((text, index) => <li key={index}>{text}</li>)}</ol>
        </details>}
        <ol>{planProduction(input).map((row) => <li key={row.step}><strong>{productionStepLabels[row.step]} · {row.requests === null ? '调用上限待确认' : `最多 ${row.requests} 次模型请求`}</strong><p>{row.detail}</p></li>)}</ol>
        {(() => { const estimate = estimateProductionUsage(input); return <section className="production-estimate" aria-label="本机用量估算"><h3>本机用量估算</h3><p><strong>文本：</strong>{countRange(estimate.textRequests)}；<strong>分镜：</strong>{countRange(estimate.sceneCount)}；<strong>图片：</strong>{countRange(estimate.imageRequests)}；<strong>配音：</strong>{countRange(estimate.speechRequests)}</p><p className="field-help">这是固定本地规则的调用量范围，不读取真实 Key、不发送请求，也不是服务商账单。{estimate.basis.join('')}</p></section>; })()}
        <div className="production-models"><h3>当前模型配置（只读，不测试连接）</h3>{modelLabels.map((label, index) => <p key={label}><strong>{label}：</strong>{!models ? '读取中……' : models[index] ? `${models[index]!.settings.model || '未填写模型'} · ${models[index]!.settings.baseUrl || '未填写地址'} · ${models[index]!.hasKey && models[index]!.encryptionAvailable ? '已配置，尚未验证可用性' : '配置未就绪'}` : '无法读取；请稍后在模型设置中检查'}</p>)}</div>
        <p className="field-help">配置未就绪不妨碍保存本地计划，但不能据此生成。当前设置摘要不写入项目；每次实际生成仍需核对当时的模型和调用范围。费用未知，超时／取消不保证服务端停止计费。</p>
        <p className="field-help">确认会更新本项目的文案、声音及输出设置，并带入文本补充要求和生图尺寸；{input.setup.executionMode === 'direct' ? '再次确认后替换分镜，保留磁盘素材。' : '保留现有分镜和素材。'}现有长文计划、短文候选可能因文案／要求变化失效，需人工复核；导出配音模式切换会使字幕依据变化。此计划不是素材清单，也不是成片质量验收。</p>
      </section>}
      {error && <div className="ai-error" role="alert">{error}</div>}
      <div className="model-dialog-actions">{planning ? <><button type="button" className="button" onClick={(event) => { event.preventDefault(); setPlanning(false); }}>返回修改设置</button><button type="button" className="button primary" onClick={() => {
        try { if (onConfirm(input) === false) setError('直接分句未应用，原项目保持不变。'); }
        catch (cause) { setError(manuscript && cause instanceof Error ? cause.message : '计划未应用，请关闭并重新打开制作设置后确认。'); }
      }}>确认计划并进入手动工作台</button></> : <button className="button primary" type="submit" disabled={working}>检查设置并查看计划</button>}</div>
    </form>
  </dialog>;
}
