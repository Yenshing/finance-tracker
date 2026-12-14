import { useMemo } from 'react';
import type { Snapshot } from '../db/types';
import { assetHistory } from '../domain/assetHistory';
import TrendLineChart, { type TrendRow, type TrendSeries } from './TrendLineChart';
import { DAYS_BY_RANGE, type RangeKey } from './trendRange';

interface Props {
  assetId: number;
  name: string;
  color: string;
  snapshots: Snapshot[];
  base: string;
  range: RangeKey;
  onRangeChange: (next: RangeKey) => void;
  /** Return to the bucket trend. */
  onBack: () => void;
}

/** One holding's value over time, from snapshots that recorded per-asset values. */
export default function AssetTrendChart({
  assetId,
  name,
  color,
  snapshots,
  base,
  range,
  onRangeChange,
  onBack,
}: Props) {
  const series: TrendSeries[] = useMemo(
    () => [{ key: 'value', label: name, color, emphasis: true }],
    [name, color],
  );

  const { data, carried, hasAnyHistory } = useMemo(() => {
    const all = assetHistory(snapshots, assetId, base);
    const days = DAYS_BY_RANGE[range];
    const cutoff =
      days === null
        ? -Infinity
        : // eslint-disable-next-line react-hooks/purity -- cutoff is intentionally "now"
          Date.now() - days * 86_400_000;
    const visible = all.filter((r) => r.takenAt >= cutoff);
    return {
      data: visible.map<TrendRow>((r) => ({
        takenAt: r.takenAt,
        localDate: r.localDate,
        value: r.value,
      })),
      carried: visible.filter((r) => r.carried).length,
      hasAnyHistory: all.some((r) => r.value !== undefined),
    };
  }, [snapshots, assetId, base, range]);

  const notes = [
    data.length < 2 && '逐檔歷史從開始記錄每檔持股的那天起累積，點數會隨每天的快照增加。',
    carried > 0 && `其中 ${carried} 個點因報價或匯率缺漏，沿用前一次快照的價格。`,
  ].filter(Boolean);

  return (
    <TrendLineChart
      title={`${name}趨勢`}
      data={data}
      series={series}
      base={base}
      range={range}
      onRangeChange={onRangeChange}
      yAxisFit="data"
      controls={
        <button
          type="button"
          onClick={onBack}
          className="rounded px-2 py-0.5 text-xs text-gray-500 hover:bg-gray-100 hover:text-gray-700"
        >
          ← 回到類別趨勢
        </button>
      }
      emptyMessage={
        hasAnyHistory ? '此區間內沒有資料' : '這檔還沒有歷史資料，下一次快照（打開 App 或按「更新報價」）後開始累積。'
      }
      footnote={notes.length > 0 ? notes.join(' ') : undefined}
    />
  );
}
