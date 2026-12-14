import { useMemo } from 'react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { assetHistory } from '../domain/assetHistory';
import { HIDDEN, useAmountsHidden, useFormatMoney, useFormatQty } from '../state/useAmountFormat';
import { useSnapshots } from '../state/useSnapshots';

interface Props {
  assetId: number;
  base: string;
  /** Stock / crypto: also plot the quantity held. */
  showQuantity: boolean;
}

const VALUE_COLOR = '#111827';
const QTY_COLOR = '#9ca3af';

/** Small history chart under the asset form: value, and quantity for priced assets. */
export default function AssetHistoryPanel({ assetId, base, showQuantity }: Props) {
  const snapshots = useSnapshots();
  const hidden = useAmountsHidden();
  const fmt = useFormatMoney();
  const fmtQty = useFormatQty();

  const rows = useMemo(
    () => assetHistory(snapshots ?? [], assetId, base).filter((r) => r.value !== undefined),
    [snapshots, assetId, base],
  );
  const carried = rows.filter((r) => r.carried).length;
  const hasQuantity = showQuantity && rows.some((r) => r.quantity !== undefined);

  return (
    <section className="mt-4 rounded-lg border border-gray-200 bg-white p-4">
      <header className="mb-2 flex items-baseline gap-2">
        <h2 className="text-sm font-semibold text-gray-700">歷史</h2>
        <span className="text-xs text-gray-400">{rows.length} 個快照</span>
      </header>

      {rows.length === 0 ? (
        <div className="flex h-32 items-center justify-center text-xs text-gray-400">
          還沒有這筆資產的歷史，下一次快照（打開 App 或按「更新報價」）後開始累積。
        </div>
      ) : (
        <div className="h-48">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={rows} margin={{ top: 4, right: 8, left: 8, bottom: 4 }}>
              <CartesianGrid stroke="#f3f4f6" strokeDasharray="3 3" />
              <XAxis
                dataKey="takenAt"
                type="number"
                scale="time"
                domain={['dataMin', 'dataMax']}
                tick={{ fontSize: 11, fill: '#9ca3af' }}
                tickFormatter={(t: number) => {
                  const d = new Date(t);
                  return `${d.getMonth() + 1}/${d.getDate()}`;
                }}
              />
              <YAxis
                yAxisId="value"
                domain={['auto', 'auto']}
                width={56}
                tick={{ fontSize: 11, fill: '#9ca3af' }}
                tickFormatter={(v: number) => (hidden ? HIDDEN : compact(v))}
              />
              {hasQuantity && (
                <YAxis
                  yAxisId="qty"
                  orientation="right"
                  domain={['auto', 'auto']}
                  width={48}
                  tick={{ fontSize: 11, fill: QTY_COLOR }}
                  tickFormatter={(v: number) => (hidden ? HIDDEN : compact(v))}
                />
              )}
              <Tooltip
                contentStyle={{ fontSize: 12, borderRadius: 6, border: '1px solid #e5e7eb' }}
                labelFormatter={(_, payload) => String(payload?.[0]?.payload?.localDate ?? '')}
                formatter={(v, name) =>
                  typeof v !== 'number' ? '—' : name === '股數' ? fmtQty(v) : fmt(v, base)
                }
              />
              <Legend iconType="circle" wrapperStyle={{ fontSize: 12, paddingTop: 4 }} />
              <Line
                yAxisId="value"
                type="monotone"
                dataKey="value"
                name="市值"
                stroke={VALUE_COLOR}
                strokeWidth={2}
                dot={rows.length <= 30 ? { r: 2 } : false}
                isAnimationActive={false}
                connectNulls
              />
              {hasQuantity && (
                <Line
                  yAxisId="qty"
                  type="stepAfter"
                  dataKey="quantity"
                  name="股數"
                  stroke={QTY_COLOR}
                  strokeWidth={1.5}
                  strokeDasharray="4 3"
                  dot={false}
                  isAnimationActive={false}
                  connectNulls
                />
              )}
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}

      {carried > 0 && (
        <p className="mt-2 text-[11px] text-gray-400">
          其中 {carried} 個點因報價或匯率缺漏，沿用前一次快照的價格。
        </p>
      )}
    </section>
  );
}

function compact(v: number): string {
  const abs = Math.abs(v);
  if (abs >= 1e8) return `${(v / 1e8).toFixed(1)}億`;
  if (abs >= 1e4) return `${(v / 1e4).toFixed(0)}萬`;
  if (abs >= 1e3) return `${(v / 1e3).toFixed(abs >= 1e4 ? 0 : 1)}k`;
  return String(Math.round(v * 100) / 100);
}
