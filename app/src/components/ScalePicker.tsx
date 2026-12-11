import { scaleLabel } from '../lib/qty';

export const SCALES = [0.5, 1, 1.5, 2, 3];

export function ScalePicker({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const options = SCALES.includes(value) ? SCALES : [...SCALES, value].sort((a, b) => a - b);
  return (
    <div className="scale">
      倍率
      {options.map((s) => (
        <button key={s} className={s === value ? 'on' : ''} onClick={() => onChange(s)}>
          {scaleLabel(s)}
        </button>
      ))}
    </div>
  );
}
