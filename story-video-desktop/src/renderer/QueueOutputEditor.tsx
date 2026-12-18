import { useState } from 'react';
import type { QueueOutput, QueueSummary } from '../shared/render-queue';

export default function QueueOutputEditor({ item, disabled, onSave }: {
  item: QueueSummary; disabled: boolean; onSave(previous: QueueOutput, next: QueueOutput): Promise<boolean>;
}) {
  const [edit, setEdit] = useState<{ previous: QueueOutput; next: QueueOutput }>();
  const { resolution, aspect, captions, reuseCache } = item.output;
  const values = edit?.next;
  const keys = ['aspect', 'resolution', 'captions', 'reuseCache'] as const;
  const stale = edit && keys.some(key => item.output[key] !== edit.previous[key]);
  const update = (fields: Partial<QueueOutput>) => { if (edit) setEdit({ ...edit, next: { ...edit.next, ...fields } }); };
  return <div>
    <p className="field-help">{aspect === 'portrait' ? '竖屏' : '横屏'} · {resolution} · {captions ? '显示字幕' : '隐藏字幕'} · {reuseCache ? '复用缓存' : '不使用缓存'}</p>
    {item.state === 'queued' && (edit && values ? <fieldset disabled={disabled}>
      <p className="field-help">只更新此等待任务，保留优先级和定时。{item.mode === 'production' && '制作快照已审核，只能修改缓存。'}</p>
      <fieldset disabled={item.mode === 'production'} className="form-row">
        <label>画面比例<select value={values.aspect} onChange={event => update({ aspect: event.target.value as QueueOutput['aspect'] })}>
          <option value="portrait">竖屏 9:16</option><option value="landscape">横屏 16:9</option>
        </select></label>
        <label>分辨率<select value={values.resolution} onChange={event => update({ resolution: event.target.value as QueueOutput['resolution'] })}>
          <option value="720p">720p</option><option value="1080p">1080p</option>
        </select></label>
        <label><input type="checkbox" checked={values.captions} onChange={event => update({ captions: event.target.checked })} />显示字幕</label>
      </fieldset>
      <label><input type="checkbox" checked={values.reuseCache} onChange={event => update({ reuseCache: event.target.checked })} />保留并复用有效镜头缓存</label>
      {stale && <p role="alert">输出参数已改变，请放弃本次修改后重新设置。</p>}
      <div className="ai-actions">
        <button className="button small" disabled={stale || keys.every(key => values[key] === edit.previous[key])} onClick={async () => { if (await onSave(edit.previous, values)) setEdit(undefined); }}>保存输出参数</button>
        <button className="text-button" onClick={() => setEdit(undefined)}>放弃修改</button>
      </div>
    </fieldset> : <button className="text-button" disabled={disabled} onClick={() => setEdit({ previous: item.output, next: item.output })}>调整输出参数</button>)}
  </div>;
}
