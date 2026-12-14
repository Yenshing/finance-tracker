import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import clsx from 'clsx';
import { db } from '../db/database';
import { snapshotsRepo } from '../db/repositories/snapshotsRepo';
import type { Snapshot } from '../db/types';
import { CATEGORIES } from '../domain/categories';
import { useFormatMoney, useFormatQty } from '../state/useAmountFormat';
import { useSnapshots } from '../state/useSnapshots';
import { todayLocalDate } from '../lib/timezone';

const PAGE = 30;

/** Every snapshot, newest first: totals, change vs the day before, per-asset detail, delete. */
export default function SnapshotList() {
  const snapshots = useSnapshots();
  const assets = useLiveQuery(() => db.assets.toArray());
  const fmt = useFormatMoney();
  const fmtQty = useFormatQty();
  const [shown, setShown] = useState(PAGE);
  const [openId, setOpenId] = useState<number | null>(null);

  const assetName = useMemo(
    () => new Map((assets ?? []).map((a) => [a.id, a.symbol ? `${a.symbol} ${a.name}` : a.name])),
    [assets],
  );

  if (!snapshots) return <div className="text-sm text-gray-500">載入中…</div>;
  if (snapshots.length === 0) {
    return <div className="text-sm text-gray-500">還沒有快照。</div>;
  }

  // useSnapshots is oldest first; show newest first and compare to the one before.
  const newestFirst = [...snapshots].reverse();

  async function remove(s: Snapshot) {
    const isToday = s.localDate === todayLocalDate();
    const ok = window.confirm(
      `確定要刪除 ${s.localDate} 的快照嗎？` +
        (isToday ? '\n\n這是今天的快照，下次打開 App 或按「更新報價」時會重新拍一張。' : ''),
    );
    if (!ok || s.id === undefined) return;
    await snapshotsRepo.remove(s.id);
    if (openId === s.id) setOpenId(null);
  }

  return (
    <div>
      <table className="w-full text-sm">
        <thead className="text-left text-xs text-gray-500">
          <tr className="border-b border-gray-200">
            <th className="py-2 pr-2 font-medium">日期</th>
            <th className="py-2 pr-2 text-right font-medium">淨資產</th>
            <th className="py-2 pr-2 text-right font-medium">較前一筆</th>
            <th className="py-2 pr-2 font-medium">註記</th>
            <th className="py-2" />
          </tr>
        </thead>
        <tbody>
          {newestFirst.slice(0, shown).map((s, i) => {
            const prev = newestFirst[i + 1];
            const comparable = prev && prev.baseCurrency === s.baseCurrency && prev.totalNetWorth !== 0;
            const pct = comparable
              ? ((s.totalNetWorth - prev.totalNetWorth) / Math.abs(prev.totalNetWorth)) * 100
              : null;
            const carried = s.holdings?.filter((h) => h.carried).length ?? 0;
            const outdated = s.holdings?.filter((h) => h.outdated).length ?? 0;
            const open = openId !== null && openId === s.id;
            return (
              <SnapshotRow
                key={s.id ?? s.localDate}
                snapshot={s}
                pct={pct}
                carried={carried}
                outdated={outdated}
                open={open}
                onToggle={() => setOpenId(open ? null : (s.id ?? null))}
                onDelete={() => void remove(s)}
                fmt={fmt}
                fmtQty={fmtQty}
                assetName={assetName}
              />
            );
          })}
        </tbody>
      </table>
      {shown < newestFirst.length && (
        <button
          type="button"
          onClick={() => setShown((n) => n + PAGE)}
          className="mt-3 text-xs text-gray-500 hover:text-gray-800"
        >
          再顯示 {Math.min(PAGE, newestFirst.length - shown)} 筆（共 {newestFirst.length} 筆）
        </button>
      )}
    </div>
  );
}

function SnapshotRow({
  snapshot: s,
  pct,
  carried,
  outdated,
  open,
  onToggle,
  onDelete,
  fmt,
  fmtQty,
  assetName,
}: {
  snapshot: Snapshot;
  pct: number | null;
  carried: number;
  outdated: number;
  open: boolean;
  onToggle: () => void;
  onDelete: () => void;
  fmt: (v: number, c: string) => string;
  fmtQty: (v: number) => string;
  assetName: Map<number | undefined, string>;
}) {
  const holdings = [...(s.holdings ?? [])].sort((a, b) => b.valueInBase - a.valueInBase);
  return (
    <>
      <tr className="border-b border-gray-100 hover:bg-gray-50">
        <td className="py-1.5 pr-2">
          <button type="button" onClick={onToggle} className="flex items-center gap-1 text-gray-800">
            <span className="w-3 text-gray-400">{open ? '▾' : '▸'}</span>
            <span className="tabular-nums">{s.localDate}</span>
          </button>
        </td>
        <td className="py-1.5 pr-2 text-right tabular-nums">{fmt(s.totalNetWorth, s.baseCurrency)}</td>
        <td
          className={clsx(
            'py-1.5 pr-2 text-right tabular-nums',
            pct !== null && pct > 0 && 'text-emerald-600',
            pct !== null && pct < 0 && 'text-red-600',
          )}
        >
          {pct === null ? '—' : `${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%`}
        </td>
        <td className="py-1.5 pr-2 text-xs">
          <div className="flex flex-wrap gap-1">
            {s.source === 'manual' && <Tag>手動</Tag>}
            {carried > 0 && <Tag tone="amber">沿用前次價格 {carried} 檔</Tag>}
            {outdated > 0 && <Tag tone="amber">報價可能過期 {outdated} 檔</Tag>}
            {s.holdings === undefined && <Tag>無逐檔資料</Tag>}
          </div>
        </td>
        <td className="py-1.5 text-right">
          <button
            type="button"
            onClick={onDelete}
            className="rounded px-2 py-0.5 text-xs text-gray-400 hover:bg-red-50 hover:text-red-700"
          >
            刪除
          </button>
        </td>
      </tr>
      {open && (
        <tr className="border-b border-gray-100 bg-gray-50">
          <td colSpan={5} className="px-6 py-3 text-xs text-gray-600">
            <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1">
              {CATEGORIES.map((c) => (
                <span key={c.key}>
                  {c.label} <span className="tabular-nums">{fmt(s.byCategory[c.key] ?? 0, s.baseCurrency)}</span>
                </span>
              ))}
              <span className="text-gray-400">
                拍攝於 {new Date(s.takenAt).toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit' })}
              </span>
            </div>
            {holdings.length > 0 ? (
              <table className="w-full">
                <tbody>
                  {holdings.map((h) => (
                    <tr key={h.assetId}>
                      <td className="py-0.5 pr-2">{assetName.get(h.assetId) ?? `已刪除的資產 #${h.assetId}`}</td>
                      <td className="py-0.5 pr-2 text-right tabular-nums">
                        {h.quantity !== undefined ? fmtQty(h.quantity) : ''}
                      </td>
                      <td className="py-0.5 pr-2 text-right tabular-nums">{fmt(h.valueInBase, s.baseCurrency)}</td>
                      <td className="py-0.5 text-amber-700">
                        {h.carried ? '沿用' : h.outdated ? '報價可能過期' : ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div className="text-gray-400">這筆快照沒有逐檔資料（記錄每檔持股之前拍的）。</div>
            )}
          </td>
        </tr>
      )}
    </>
  );
}

function Tag({ children, tone }: { children: React.ReactNode; tone?: 'amber' }) {
  return (
    <span
      className={clsx(
        'rounded px-1.5 py-0.5',
        tone === 'amber' ? 'bg-amber-100 text-amber-800' : 'bg-gray-100 text-gray-600',
      )}
    >
      {children}
    </span>
  );
}
