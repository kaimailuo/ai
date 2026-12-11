import type { AudioFade } from '../shared/audio-edit';

export default function AudioFadeEditor({ label, value = {}, disabled, onChange }: {
  label: string;
  value?: AudioFade;
  disabled: boolean;
  onChange(value: AudioFade): void;
}) {
  const { fadeIn, fadeOut } = value;
  const controls = [{ field: 'fadeIn', title: '淡入' }, { field: 'fadeOut', title: '淡出' }] as const;
  return <>{controls.map(({ field, title }) => (
    <label key={field}>{label}{title}（秒）<input aria-label={`${label}${title}`} type="number" min={0} max={60} step="any"
      disabled={disabled} value={value[field] ?? 0} onChange={(event) => {
        const seconds = event.target.valueAsNumber;
        if (Number.isFinite(seconds) && seconds >= 0 && seconds <= 60) onChange({ fadeIn, fadeOut, [field]: seconds });
      }} /></label>
  ))}</>;
}
