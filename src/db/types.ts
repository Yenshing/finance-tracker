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
  source: 'auto' | 'manual';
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
