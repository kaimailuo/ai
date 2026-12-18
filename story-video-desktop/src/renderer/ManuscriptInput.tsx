import { useRef, useState } from 'react';
import type { WritingSkill } from '../shared/manuscript-skills';
import type { Manuscript } from '../shared/script-desk';

export function referenceName(item: Manuscript) {
  return item.folder ? item.folder + '/' + item.title : item.title;
}

export default function ManuscriptInput({ value, onChange, onSend, skills, items, chooseSkill, addReference }: {
  value: string; onChange(text: string): void; onSend(): void; skills: readonly WritingSkill[];
  items: Manuscript[]; chooseSkill(id: string): void; addReference(id: string): void;
}) {
  const field = useRef<HTMLTextAreaElement>(null);
  const [menu, setMenu] = useState<{ start: number; end: number; ref: boolean; filter: string }>();
  const [cursor, setCursor] = useState(0);
  function edit(text: string, end: number) {
    onChange(text); setCursor(0);
    const match = /(?:^|\s)([@/])([^\s@/]*)$/u.exec(text.slice(0, end));
    setMenu(match ? { start: end - match[2].length - 1, end, ref: match[1] === '@', filter: match[2] } : undefined);
  }
  const choices = menu ? (menu.ref ? items.map(item => ({ id: item.id, title: referenceName(item) })) : skills)
    .filter(row => row.title.toLowerCase().includes(menu.filter.toLowerCase())) : [];
  function choose(id: string) {
    if (!menu) return;
    if (menu.ref) addReference(id); else chooseSkill(id);
    onChange(value.slice(0, menu.start) + value.slice(menu.end)); setMenu(undefined);
    requestAnimationFrame(() => { field.current?.focus(); field.current?.setSelectionRange(menu.start, menu.start); });
  }
  return <div>
    <label>本轮要求<textarea ref={field} aria-label="稿件对话要求" value={value} rows={3} maxLength={4000}
      onChange={event => edit(event.target.value, event.target.selectionStart)}
      onBlur={() => setMenu(undefined)} onClick={() => setMenu(undefined)}
      onKeyDown={event => {
        if (event.nativeEvent.isComposing || event.keyCode === 229) return;
        if (event.key === 'Escape') { setMenu(undefined); return; }
        if (menu && choices.length && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
          event.preventDefault(); setCursor((cursor + choices.length + (event.key === 'ArrowUp' ? -1 : 1)) % choices.length); return;
        }
        if (event.key === 'Enter' && !event.shiftKey) {
          event.preventDefault();
          if (menu) { if (choices[cursor]) choose(choices[cursor].id); else setMenu(undefined); }
          else onSend();
        } else if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) setMenu(undefined);
      }} placeholder="@ 引用稿件，/ 切换技能，回车发送，Shift + 回车换行" /></label>
    {menu && <div className="ai-actions" aria-label="输入候选">
      {choices.map((choice, index) => <button key={choice.id} type="button" className={index === cursor ? 'button primary small' : 'button small'}
        onMouseDown={event => event.preventDefault()} onClick={() => choose(choice.id)}>{choice.title}</button>)}
      {!choices.length && <span className="field-help">没有匹配项，按 Esc 关闭。</span>}
    </div>}
    <button type="button" className="text-button" disabled={value.length > 3998} onClick={() => {
      const next = value + (value && !/\s$/u.test(value) ? ' @' : '@'); edit(next, next.length); field.current?.focus();
    }}>@ 引用</button>
  </div>;
}
