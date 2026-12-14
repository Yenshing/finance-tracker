import { useMemo } from 'react';
import clsx from 'clsx';
import type { TrendFocus } from '../state/uiPreferences';
import type { Snapshot } from '../db/types';
import { CATEGORY_BY_KEY } from '../domain/categories';
import TrendLineChart, {
  type TrendRow,
  type TrendSeries,
} from './TrendLineChart';
import { DAYS_BY_RANGE, type RangeKey } from './trendRange';

export type { RangeKey } from './trendRange';

interface Props {
  snapshots: Snapshot[];
  base: string;
  range: RangeKey;
  onRangeChange: (next: RangeKey) => void;
  focus: TrendFocus;
  onFocusChange: (next: TrendFocus) => void;
}

const SERIES: TrendSeries[] = [
  { key: 'liquid', label: '流動資金', color: CATEGORY_BY_KEY.liquid.hex },
  { key: 'investment', label: '投資', color: CATEGORY_BY_KEY.investment.hex },
  { key: 'fixed', label: '固定資產', color: CATEGORY_BY_KEY.fixed.hex },
  { key: 'netWorth', label: '淨資產', color: '#111827', emphasis: true },
];

export default function NetWorthLineChart({
  snapshots,
  base,
  range,
  onRangeChange,
  focus,
  onFocusChange,
}: Props) {
  // One line alone gets a data-fitted Y axis so its slope is visible; all
  // lines together stay anchored at 0 so their sizes compare honestly.
  const series = focus === 'all' ? SERIES : SERIES.filter((s) => s.key === focus);

  const { data, carriedSnapshots, outdatedSnapshots } = useMemo(() => {
    const days = DAYS_BY_RANGE[range];
    const cutoff =
      days === null
        ? -Infinity
        : // eslint-disable-next-line react-hooks/purity -- cutoff is intentionally "now"
          Date.now() - days * 86_400_000;
    const visible = snapshots.filter((s) => s.baseCurrency === base && s.takenAt >= cutoff);
    const rows = visible
      .map<TrendRow>((s) => ({
        takenAt: s.takenAt,
        localDate: s.localDate,
        liquid: s.byCategory.liquid ?? 0,
        investment: s.byCategory.investment ?? 0,
        fixed: s.byCategory.fixed ?? 0,
        netWorth: s.totalNetWorth,
      }))
      .sort((a, b) => a.takenAt - b.takenAt);
    return {
      data: rows,
      carriedSnapshots: visible.filter((s) => s.holdings?.some((h) => h.carried)).length,
      outdatedSnapshots: visible.filter((s) => s.holdings?.some((h) => h.outdated)).length,
    };
  }, [snapshots, base, range]);

  const filteredOutCount =
    snapshots.length - snapshots.filter((s) => s.baseCurrency === base).length;

  return (
    <TrendLineChart
      title="資產趨勢"
      data={data}
      series={series}
      yAxisFit={focus === 'all' ? 'zero' : 'data'}
      controls={<FocusPicker focus={focus} onChange={onFocusChange} />}
      base={base}
      range={range}
      onRangeChange={onRangeChange}
      emptyMessage={
        snapshots.length === 0
          ? '尚無歷史資料。每天打開 App、或按「更新報價」會自動拍快照。'
          : '此區間內沒有資料'
      }
      footnote={
        [
          filteredOutCount > 0 && `有 ${filteredOutCount} 筆快照使用其他幣別未顯示。`,
          carriedSnapshots > 0 &&
            `此區間有 ${carriedSnapshots} 個快照因報價或匯率缺漏，部分持股沿用前一次快照的價格。`,
          outdatedSnapshots > 0 &&
            `有 ${outdatedSnapshots} 個快照含可能過期的報價（詳見設定頁的快照清單）。`,
        ]
          .filter(Boolean)
          .join(' ') || undefined
      }
    />
  );
}

const FOCUS_OPTIONS: { key: TrendFocus; label: string; color?: string }[] = [
  { key: 'all', label: '全部' },
  ...SERIES.map((s) => ({ key: s.key as TrendFocus, label: s.label, color: s.color })),
];

function FocusPicker({
  focus,
  onChange,
}: {
  focus: TrendFocus;
  onChange: (next: TrendFocus) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1" role="group" aria-label="顯示的線">
      {FOCUS_OPTIONS.map((opt) => (
        <button
          key={opt.key}
          type="button"
          onClick={() => onChange(opt.key)}
          aria-pressed={focus === opt.key}
          className={clsx(
            'flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium transition-colors',
            focus === opt.key
              ? 'border-gray-900 bg-gray-900 text-white'
              : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50',
          )}
        >
          {opt.color && (
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: opt.color }} />
          )}
          {opt.label}
        </button>
      ))}
    </div>
  );
}
