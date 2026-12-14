export type Category = 'liquid' | 'investment' | 'fixed';

export type AssetType =
  | 'cash'
  | 'stock'
  | 'crypto'
  | 'real_estate'
  | 'vehicle'
  | 'custom';

export type Broker = 'sub_broker' | 'overseas' | 'tw_broker';

export interface Asset {
  id?: number;
  category: Category;
  type: AssetType;
  name: string;
  currency: string;
  symbol?: string;
  quantity?: number;
  broker?: Broker;
  manualValue?: number;
  manualUnitPrice?: number;
  /**
   * Optional average cost per unit (share / coin) in the asset's own
   * currency, for stock and crypto. Record-only: it never affects valuation,
   * snapshots or net worth.
   */
  avgCost?: number;
  notes?: string;
  archivedAt?: number;
  createdAt: number;
  updatedAt: number;
}

export interface PriceCacheRow {
  symbol: string;
  price: number;
  currency: string;
  fetchedAt: number;
}

export interface FxCacheRow {
  pair: string;
  from: string;
  to: string;
  rate: number;
  fetchedAt: number;
}

export interface Snapshot {
  id?: number;
  takenAt: number;
  localDate: string;
  baseCurrency: string;
  totalNetWorth: number;
  byCategory: Record<Category, number>;
  /**
   * Per-broker breakdown of the `investment` category, added later than the
   * core schema. Older snapshots may not have this — chart code must handle
   * the undefined case (line will skip those points).
   */
  byInvestmentBucket?: {
    us_sub_broker: number;
    us_overseas: number;
    tw_stock: number;
    crypto: number;
    other: number;
  };
  /**
   * Per-asset values, added later than the core schema (older snapshots lack
   * it). Lets the app chart any single holding over time.
   */
  holdings?: SnapshotHolding[];
  source: 'auto' | 'manual';
}

export interface SnapshotHolding {
  assetId: number;
  valueInBase: number;
  /** Units held (stock / crypto only), so a carried value can follow quantity changes. */
  quantity?: number;
  /**
   * The quote or FX rate was missing when the snapshot was taken, so this
   * value was carried forward from the previous snapshot's unit value.
   */
  carried?: boolean;
  /**
   * The quote looked outdated (older than the rest of its market, or past its
   * normal update time) when the snapshot was taken. The value is still used.
   */
  outdated?: boolean;
}

export interface LinkedFileMeta {
  /** Persisted FileSystemFileHandle. Survives reload via IndexedDB structured-clone. */
  handle: FileSystemFileHandle;
  /** Display name shown in UI. */
  name: string;
  /** When the user first picked this file. */
  linkedAt: number;
  /** Last time we wrote DB state to the file. */
  lastWriteAt: number;
  /** The `exportedAt` value of the last bundle we wrote — used for reconciliation. */
  lastWriteExportedAt: number;
}

/** Second linked file that receives the privacy-stripped public status JSON. */
export interface PublicStatusFileMeta {
  handle: FileSystemFileHandle;
  name: string;
  linkedAt: number;
  lastWriteAt?: number;
}

export interface SettingsRow {
  key: 'app';
  baseCurrency: string;
  lastAutoSnapshotDate?: string;
  linkedFile?: LinkedFileMeta;
  publicStatusFile?: PublicStatusFileMeta;
}
