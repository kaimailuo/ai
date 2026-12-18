import { useState } from 'react';
import { captionStyleSchema, defaultCaptionStyle, type CaptionStyle } from '../shared/caption-style';

export default function CaptionStyleEditor({ value, disabled, onChange, labelPrefix = '' }: { value?: CaptionStyle; disabled: boolean; onChange(value: CaptionStyle): void; labelPrefix?: string }) {
  const style = value ?? defaultCaptionStyle;
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState('');
  function editWords(text: string) {
    setDraft(text);
    const blockedWords = text.split(/[\n,，]/u).map(word => word.trim()).filter(Boolean);
    const parsed = captionStyleSchema.safeParse({ ...style, blockedWords });
    if (!parsed.success) {
      setError('最多 100 个屏蔽词，每个最多 32 字。当前修改尚未生效。');
      return;
    }
    setError('');
    onChange(parsed.data);
  }
  const change = (partial: Partial<CaptionStyle>) => { const parsed = captionStyleSchema.safeParse({ ...style, ...partial }); if (parsed.success) onChange(parsed.data); };
  return <fieldset disabled={disabled}><legend>字幕样式与安全区域</legend>
    <div className="form-row"><label>字幕字体<select aria-label={`${labelPrefix}字幕字体`} value={style.font} onChange={(event) => change({ font: event.target.value as CaptionStyle['font'] })}>{captionStyleSchema.shape.font.options.map((font) => <option key={font}>{font}</option>)}</select></label>
      <label>字幕字号倍率<input aria-label={`${labelPrefix}字幕字号倍率`} type="number" min={0.5} max={2} step={0.1} value={style.scale} onChange={(event) => change({ scale: event.target.valueAsNumber })} /></label>
      <label>字幕位置<select aria-label={`${labelPrefix}字幕位置`} value={style.position} onChange={(event) => change({ position: event.target.value as CaptionStyle['position'] })}><option value="top">顶部</option><option value="center">居中</option><option value="bottom">底部</option></select></label></div>
    <div className="form-row"><label>字幕文字颜色<input aria-label={`${labelPrefix}字幕文字颜色`} type="color" value={style.color} onChange={(event) => change({ color: event.target.value })} /></label>
      <label>字幕描边颜色<input aria-label={`${labelPrefix}字幕描边颜色`} type="color" value={style.outlineColor} onChange={(event) => change({ outlineColor: event.target.value })} /></label>
      <label>字幕安全边距（%）<input aria-label={`${labelPrefix}字幕安全边距（%）`} type="number" min={4} max={25} step={1} value={style.safePercent} onChange={(event) => change({ safePercent: event.target.valueAsNumber })} /></label></div>
    <label>字幕屏蔽词（每行一个）<textarea aria-label={`${labelPrefix}字幕屏蔽词`} maxLength={3399} value={draft ?? (style.blockedWords ?? []).join('\n')}
      onChange={event => editWords(event.target.value)} onBlur={() => { if (!error) setDraft(null); }} /></label>
    {error && <p role="alert">{error}</p>}
    <p className="field-help">静态预览、MP4、SRT 和 ASS 共用遮盖规则；命中的词按字符数显示为星号。屏蔽词只影响字幕显示和导出，不修改正文或配音稿。文字超过安全区域会阻止导出；字体缺失由系统回退，请核对成片。</p>
  </fieldset>;
}
