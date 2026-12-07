import { useState } from 'react';
import clsx from 'clsx';
import AmountInput from './AmountInput';
import { stepQuantity } from '../lib/stepQuantity';

interface Props {
  value: string;
  onChange: (next: string) => void;
  /** TW stocks trade in 張 (1000 shares) or 零股; others step by 1. */
  market: 'TW' | 'US';
  placeholder?: string;
  required?: boolean;
}

const LOT = 1000;

/** Share-count input with − / + buttons, so small adjustments need no typing. */
export default function QuantityStepper({ value, onChange, market, placeholder, required }: Props) {
  const [unit, setUnit] = useState<'lot' | 'share'>('lot');
  const step = market === 'TW' && unit === 'lot' ? LOT : 1;
  const stepLabel = step === LOT ? '1 張' : '1 股';

  function bump(sign: 1 | -1) {
    const next = stepQuantity(value, sign * step);
    if (next !== null) onChange(next);
  }

  const button =
    'h-9 w-9 shrink-0 rounded-md border border-gray-300 bg-white text-base font-medium text-gray-700 hover:bg-gray-50 active:bg-gray-100';

  return (
    <div className="space-y-1.5">
      <div className="flex items-start gap-1.5">
        <button type="button" onClick={() => bump(-1)} className={button} aria-label={`減少 ${stepLabel}`} title={`減少 ${stepLabel}`}>
          −
        </button>
        <div className="min-w-0 flex-1">
          <AmountInput value={value} onChange={onChange} placeholder={placeholder} required={required} />
        </div>
        <button type="button" onClick={() => bump(1)} className={button} aria-label={`增加 ${stepLabel}`} title={`增加 ${stepLabel}`}>
          +
        </button>
      </div>
      {market === 'TW' && (
        <div className="flex items-center justify-end gap-1 text-xs text-gray-500">
          <span>每次</span>
          {(['lot', 'share'] as const).map((u) => (
            <button
              key={u}
              type="button"
              onClick={() => setUnit(u)}
              aria-pressed={unit === u}
              className={clsx(
                'rounded px-1.5 py-0.5',
                unit === u ? 'bg-gray-900 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200',
              )}
            >
              {u === 'lot' ? '1 張' : '1 股'}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
