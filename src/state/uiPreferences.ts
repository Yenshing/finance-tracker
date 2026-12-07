import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type AssetSortMode = 'value_desc' | 'name_asc';

/** Which line the dashboard trend chart shows: all of them, or one alone. */
export type TrendFocus = 'all' | 'netWorth' | 'liquid' | 'investment' | 'fixed';

interface UiState {
  amountsHidden: boolean;
  toggleAmountsHidden: () => void;
  assetSort: AssetSortMode;
  setAssetSort: (mode: AssetSortMode) => void;
  trendFocus: TrendFocus;
  setTrendFocus: (focus: TrendFocus) => void;
}

export const useUiStore = create<UiState>()(
  persist(
    (set) => ({
      amountsHidden: false,
      toggleAmountsHidden: () =>
        set((s) => ({ amountsHidden: !s.amountsHidden })),
      assetSort: 'value_desc',
      setAssetSort: (mode) => set({ assetSort: mode }),
      trendFocus: 'all',
      setTrendFocus: (focus) => set({ trendFocus: focus }),
    }),
    { name: 'finance-tracker:ui-prefs' },
  ),
);
