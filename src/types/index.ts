// Metric type definition (UI only)
export interface Metric {
  title: string;
  value: string;
  trend?: 'up' | 'down' | 'neutral';
  description?: string;
  icon?: string;
}

// Generic API response wrapper from backend
export interface ApiResponse<T> {
  success: boolean;
  data: T;
  error?: string;
}

// Backend BlobResponse - matches api.BlobResponse from swagger
export interface BlobResponse {
  network_id: number;
  network_name: string;
  /** Including block; null while the transaction is pending. */
  block_number: number | null;
  blob_index: number;
  tx_hash: string;
  transaction_url?: string;
  from_address: string;
  from_address_url?: string;
  block_url?: string;
  blob_size_bytes: number;
  base_fee_per_blob_gas: string;
  base_fee_per_blob_gas_gwei?: string;
  /**
   * Blob fee-cap headroom (max_fee_per_blob_gas minus the blob base fee),
   * which is never paid. Not a priority fee; see priority_fee_per_gas.
   */
  tip_per_blob_gas: string;
  tip_per_blob_gas_gwei?: string;
  /**
   * The transaction's EIP-1559 priority fee cap in wei: its bid for a blob
   * slot, since builders order competing blob transactions by the priority
   * fee paid on execution gas. Omitted for rows indexed before it was stored.
   */
  max_priority_fee_per_gas?: string;
  max_priority_fee_per_gas_gwei?: string;
  /** The transaction's EIP-1559 total fee cap in wei. Omitted for older rows. */
  max_fee_per_gas?: string;
  max_fee_per_gas_gwei?: string;
  /**
   * Priority fee actually paid per execution gas, in wei. Omitted for
   * pending blobs (unknown until inclusion) and for older rows.
   */
  priority_fee_per_gas?: string;
  priority_fee_per_gas_gwei?: string;
  total_cost_wei?: string;
  total_cost_eth: string;
  timestamp: string;
  confirmed: boolean;
  user_attribution?: string;
  max_fee_per_blob_gas?: string;
  max_fee_per_blob_gas_gwei?: string;
  blob_gas_used?: number;
  realized_cost_wei?: string;
  max_cost_wei?: string;
  fee_cap_headroom_wei?: string;
  fee_cap_headroom_percent?: string;
  /** Beacon slot of the including block. Omitted for pending blobs and for networks without a configured beacon genesis. */
  slot?: number;
  /** This blob's own EIP-4844 versioned hash (0x01-prefixed). Omitted for rows indexed before versioned hashes were stored. */
  versioned_hash?: string;
  /** All versioned hashes carried by this blob's transaction. Omitted for rows indexed before versioned hashes were stored. */
  versioned_hashes?: string[];
  /** Position of the carrying transaction within its block. Omitted for pending blobs and for older rows. */
  tx_index?: number;
  /** When our node first saw this transaction pending. Omitted when it was never seen before inclusion. */
  first_seen_at?: string;
  /**
   * Milliseconds from first_seen_at to the including block's slot start.
   * Signed: a negative value means our node only saw the transaction after
   * the slot had started, so the builder had it before we did. Omitted when
   * the transaction was never seen pending.
   */
  time_to_inclusion_ms?: number;
}

/**
 * One blob transaction, assembled for the transaction detail page: every blob
 * row the indexer holds for a tx hash, plus the row that carries the fields
 * they all share (sender, fees, including block, timestamp).
 */
export interface BlobTransaction {
  txHash: string;
  /** Blob rows for this transaction, ordered by blob index. Never empty. */
  blobs: BlobResponse[];
  /** Row the transaction-level fields are read from. */
  primary: BlobResponse;
  /** Including block, or null while the transaction is still pending. */
  blockNumber: number | null;
  confirmed: boolean;
  /**
   * Whether `blobs` holds every blob the transaction carries. False when only
   * part of the transaction could be assembled (pending rows, or a block
   * lookup that failed), so totals derived from `blobs` are lower bounds.
   */
  blobsComplete: boolean;
}

// ---- WebSocket Live Data Types ----

export type BlobWebSocketConnectionState =
  | 'connecting'
  | 'connected'
  | 'stale'
  | 'reconnecting'
  | 'disconnected';

export type SubscribableBlobEventType =
  | 'new_block'
  | 'mempool_update'
  | 'stats_update'
  | 'users_update';

export type BlobWebSocketEventType = SubscribableBlobEventType | 'ping' | 'pong';

// The indexer attaches pricing to every new_block broadcast and every
// block_snapshot entry; a partial event is never sent, so live consumers can
// rely on capacity data being present.
export interface NewBlockData {
  block_number: number;
  blob_count: number;
  timestamp: string;
  blobs: BlobResponse[];
  pricing: BackendBlobPricingRecentBlock;
  /** Builder attribution. Omitted for blocks the backfill has not reached. */
  builder?: BlockBuilderResponse;
}

// transformNewBlockData is also reused to rebuild blocks from REST blob
// feeds, which carry no pricing payload; this looser shape keeps that path
// typed without weakening the wire guarantee above.
export type NewBlockInput = Omit<NewBlockData, 'pricing'> & {
  pricing?: BackendBlobPricingRecentBlock;
  /**
   * Candidate snapshot, which only the REST block endpoint serves. Kept off
   * NewBlockData so the wire guarantee above still describes live blocks.
   */
  candidates?: BlobInclusionCandidateResponse[];
};

export interface NewBlockEvent {
  type: 'new_block';
  data: NewBlockData;
}

export interface BlockSnapshotData {
  blocks: NewBlockData[];
}

// Sent once by the server on every (re)connect with the most recent blocks,
// newest first, so blocks broadcast during a reconnect window are recovered.
export interface BlockSnapshotEvent {
  type: 'block_snapshot';
  data: BlockSnapshotData;
}

export type MempoolUpdateData =
  | {
      action: 'add';
      blob: BlobResponse;
    }
  | {
      action: 'remove';
      blob: Pick<BlobResponse, 'network_id' | 'network_name' | 'tx_hash'>;
    };

export interface MempoolUpdateEvent {
  type: 'mempool_update';
  data: MempoolUpdateData;
}

export type WebSocketStatsResponse = Omit<BackendStatsResponse, 'network_id' | 'network_name'> &
  Partial<Pick<BackendStatsResponse, 'network_id' | 'network_name'>>;

export interface StatsUpdateEvent {
  type: 'stats_update';
  data: WebSocketStatsResponse;
}

export interface UsersUpdateEvent {
  type: 'users_update';
  // Window the aggregates cover; clients drop events that don't match their
  // selected range instead of overwriting a differently-scoped view.
  range: BackendUsersRange;
  // Row grouping of the payload. Absent for per-address rows; "entity" tags
  // the entity-grouped variant the backend broadcasts alongside them.
  // Clients must filter on this or the two variants overwrite each other.
  group?: string;
  data: UserResponse[];
}

export interface PingEvent {
  type: 'ping';
}

export interface PongEvent {
  type: 'pong';
}

export type HeartbeatEvent = PingEvent | PongEvent;

export type BlobWebSocketEvent =
  | NewBlockEvent
  | BlockSnapshotEvent
  | MempoolUpdateEvent
  | StatsUpdateEvent
  | UsersUpdateEvent
  | HeartbeatEvent;

export type LiveBlobWebSocketEvent = Exclude<BlobWebSocketEvent, HeartbeatEvent>;

export interface BlobWebSocketEventMap {
  new_block: NewBlockEvent;
  block_snapshot: BlockSnapshotEvent;
  mempool_update: MempoolUpdateEvent;
  stats_update: StatsUpdateEvent;
  users_update: UsersUpdateEvent;
}

// Every event type deliverable to live subscribers: the subscribable set plus
// the connection-lifecycle block_snapshot the server always sends.
export type LiveBlobEventType = keyof BlobWebSocketEventMap;

export type LatestBlobWebSocketEvents = {
  [EventType in SubscribableBlobEventType]?: BlobWebSocketEventMap[EventType];
};

export interface BlobWebSocketSubscribeMessage {
  subscribe: SubscribableBlobEventType[];
}

// Frontend Block type (transformed from BlobResponse for display)
export interface Block {
  id: number;
  number: string;
  blockUrl?: string;
  blobCount: number;
  blobGasUsed: number;
  blobGasTarget: number;
  blobGasLimit: number;
  targetBlobs: number;
  maxBlobs: number;
  availableBlobs: number;
  baseFeeGwei: string;
  utilizationPercent: number;
  isFull: boolean;
  isAboveTarget: boolean;
  /** ISO-8601 timestamp; formatted for display via `<RelativeTime>`. */
  timestamp: string;
  attribution: string[];
  blobs: BlobResponse[];
  /** Builder attribution. Absent for blocks the backfill has not reached. */
  builder?: BlockBuilderResponse;
  /**
   * Pending blob transactions our node held at this block's slot start. Only
   * the REST block endpoint serves them, so live blocks never carry any.
   */
  candidates?: BlobInclusionCandidateResponse[];
}

// Latest blocks response (frontend-shaped)
export interface LatestBlocksResponse {
  data: Block[];
}

/**
 * One entry from the mempool feed, transformed for display.
 *
 * Despite the name, an entry is a single pending blob rather than a whole
 * transaction: a multi-blob transaction arrives as several entries sharing a
 * tx hash, each carrying its own blob's size and cost. Roll them up with
 * `groupMempoolByTransaction` before showing transaction-level figures.
 */
export interface MempoolTransaction {
  id: number;
  txHash: string;
  transactionUrl?: string;
  fromAddress: string;
  fromAddressFull: string;
  fromAddressUrl?: string;
  user: string | null;
  /**
   * Blobs this entry accounts for, which every payload the indexer sends
   * makes exactly one. The transaction's blob count comes from its versioned
   * hash list, not from here.
   */
  blobCount: number;
  /** This entry's own blob. */
  blobSizeBytes: number;
  baseFeeGwei: string;
  tipGwei: string;
  maxFeeGwei: string;
  feeHeadroom: string;
  /** This entry's own blob, so a transaction's cost is the sum of its entries'. */
  realizedCost: string;
  maxCost: string;
  estimatedCost: string;
  /** ISO-8601 timestamp of first-seen; formatted for display via `<RelativeTime>`. */
  timeInMempool: string;
  rawBlob: BlobResponse;
}

// Mempool response (frontend-shaped)
export interface MempoolResponse {
  data: MempoolTransaction[];
}

export interface BlobPricingParams {
  target: number;
  max: number;
  updateFraction: number;
  targetGas: number;
  maxGas: number;
}

export interface BackendBlobPricingParams {
  target: number;
  max: number;
  update_fraction: number;
  target_gas: number;
  max_gas: number;
}

export interface BackendNextBlockFeeEstimate {
  low: string;
  high: string;
}

export interface BackendBlobMarketPressure {
  recent_blocks_above_target: number;
  consecutive_full_blocks: number;
  percent_recent_blocks_at_max_blobs: number;
  predicted_direction: string;
  next_block_fee_estimate: BackendNextBlockFeeEstimate;
}

export interface BlobMarketPressure {
  recentBlocksAboveTarget: number;
  consecutiveFullBlocks: number;
  percentRecentBlocksAtMaxBlobs: number;
  predictedDirection: string;
  nextBlockFeeEstimate: {
    low: string;
    high: string;
  };
}

export interface BackendBlobPricingRecentBlock {
  block_number: number;
  block_timestamp: string;
  blob_count: number;
  blob_gas_used: number;
  blob_gas_target: number;
  blob_gas_limit: number;
  excess_blob_gas: number;
  blob_base_fee: string;
  blob_base_fee_gwei: string;
  utilization_ratio: string;
  blob_params_target: number;
  blob_params_max: number;
  target_blobs: number;
  max_blobs: number;
  available_blobs: number;
  utilization_percent: number;
  is_full: boolean;
  is_above_target: boolean;
  update_fraction: number;
  /**
   * Builder attribution, served on /blob/pricing recent_blocks only (the
   * pricing object on a websocket block leaves it out, since the block
   * carries its own). Omitted for blocks the backfill has not reached.
   */
  builder?: BlockBuilderResponse;
}

export interface BlobPricingRecentBlock {
  blockNumber: number;
  blockTimestamp: string;
  blobCount: number;
  blobGasUsed: number;
  blobGasTarget: number;
  blobGasLimit: number;
  excessBlobGas: number;
  blobBaseFee: string;
  blobBaseFeeGwei: string;
  utilizationRatio: number;
  targetBlobs: number;
  maxBlobs: number;
  availableBlobs: number;
  utilizationPercent: number;
  isFull: boolean;
  isAboveTarget: boolean;
}

export interface BackendBlobPricingResponse {
  network_id: number;
  network_name: string;
  current_base_fee: string;
  current_base_fee_gwei: string;
  current_excess_gas: number;
  current_utilization: string;
  predicted_next_fee: string;
  predicted_next_fee_gwei: string;
  fork_stage: string;
  blob_params: BackendBlobPricingParams;
  market_pressure: BackendBlobMarketPressure;
  recent_blocks: BackendBlobPricingRecentBlock[];
}

export interface BlobPricing {
  networkId: number;
  networkName: string;
  currentBaseFee: string;
  /** Raw wei value, kept unformatted for BigInt fee comparisons. */
  currentBaseFeeWei: string;
  currentBaseFeeGwei: string;
  currentExcessGas: number;
  currentUtilization: number;
  predictedNextFee: string;
  predictedNextFeeGwei: string;
  forkStage: string;
  blobParams: BlobPricingParams;
  marketPressure: BlobMarketPressure;
  recentBlocks: BlobPricingRecentBlock[];
}

// Time window accepted by /users and echoed on users_update events
export type BackendUsersRange = '1h' | '24h' | '7d' | '30d' | 'all';

// Backend UserResponse - matches api.UserResponse from swagger
export interface UserResponse {
  network_id: number;
  network_name?: string;
  address: string;
  name?: string;
  category?: string;
  /** Entity key of a group=entity row; absent on per-address rows. */
  key?: string;
  /** Member addresses of a group=entity row, busiest first. */
  addresses?: string[];
  blob_count: number;
  total_cost_wei?: string;
  total_cost_eth: string;
  last_timestamp: string;
  blob_share_percent?: number;
  spend_share_percent?: number;
}

// Frontend User type (transformed for display)
export interface User {
  id: number;
  name: string;
  /** Sender address; for an entity-grouped row, the busiest member. */
  address: string;
  /** False when the backend had no attribution and name is a truncated address. */
  attributed: boolean;
  /** Canonical entity key of a grouped row; absent on per-address rows. */
  key?: string;
  /** Member addresses of a grouped row, busiest first. */
  addresses?: string[];
  dataCount: number;
  percentage: number;
  totalCostEth: string;
  totalCostWei?: string;
  lastTimestamp: string;
}

// Backend EntityAddressResponse - matches api.EntityAddressResponse from swagger
export interface BackendEntityAddress {
  address: string;
  blob_count: number;
  total_cost_wei: string;
  total_cost_eth: string;
  /** Absent when the address has no indexed activity. */
  last_timestamp?: string;
  /** False when attributed only in indexed history (retired from the registry). */
  in_registry: boolean;
}

// Backend EntityResponse - matches api.EntityResponse from swagger
export interface BackendEntityResponse {
  chain_id: number;
  network_name?: string;
  key: string;
  name: string;
  category: string;
  range: string;
  blob_count: number;
  total_cost_wei: string;
  total_cost_eth: string;
  last_timestamp?: string;
  blob_share_percent: number;
  spend_share_percent: number;
  addresses: BackendEntityAddress[];
}

/** Aggregated blob stats for one sender address of an attributed entity. */
export interface EntityAddressStats {
  address: string;
  dataCount: number;
  totalCostEth: string;
  totalCostWei?: string;
  /** Null when the address has no indexed activity in the range. */
  lastTimestamp: string | null;
  /** False when attributed only in indexed history (retired from the registry). */
  inRegistry: boolean;
}

/**
 * An attributed entity with stats aggregated across every sender address
 * attributed to it (frontend shape; see lib/api/entities.ts).
 */
export interface EntityDetail {
  /** Canonical backend entity key (underscore form). */
  key: string;
  /** URL slug the entity page is addressed by (hyphen form of the key). */
  slug: string;
  /** Canonical display name from the attribution registry. */
  name: string;
  category: string;
  /**
   * Every attributed address, busiest first, including registry addresses
   * with no indexed activity on the network.
   */
  addresses: EntityAddressStats[];
  totalDataCount: number;
  /** Exact wei sum across addresses, as a decimal string. */
  totalCostWei: string;
  totalCostEth: string;
  /** Most recent activity across addresses; null when none is indexed. */
  lastTimestamp: string | null;
  /** Share of all blobs posted in the range, in percent. */
  blobSharePercent: number;
  /** Share of all blob spend in the range, in percent. */
  spendSharePercent: number;
}

// Top users response (frontend-shaped)
export interface TopUsersResponse {
  data: User[];
  // True when every row's percentage is the server share of all blobs in the
  // window; false when it is the local fallback share of just the returned
  // rows. Consumers labeling the number must not claim "of total" for the
  // fallback denominator.
  hasServerShares?: boolean;
}

// Backend StatsResponse - matches api.StatsResponse from swagger
export interface BackendStatsResponse {
  network_id: number;
  network_name: string;
  total_blobs: number;
  total_confirmed_blobs: number;
  total_pending_blobs: number;
  average_base_fee_per_blob_gas_wei?: string;
  average_tip_per_blob_gas_wei?: string;
  average_total_cost_wei?: string;
  average_base_fee: string;
  average_tip: string;
  average_total_cost: string;
  last_indexed_block: number;
  last_indexed_time: string;
}

// Frontend NetworkStats (transformed for display)
export interface NetworkStats {
  averageBaseFee: string;
  totalBlobs: number;
  totalConfirmedBlobs: number;
  pendingBlobsCount: number;
  avgBlobsPerBlock: number;
  averageTip: string;
  averageTotalCost: string;
  lastIndexedBlock: number;
  lastIndexedTime: string;
}

// Stats response (frontend-shaped)
export interface StatsResponse {
  data: NetworkStats;
}

// Rolling stats response from /stats/windows
export type RollingWindowKey = '5m' | '1h' | '24h' | '7d' | '30d';

export interface BackendStatsWindow {
  window: RollingWindowKey | string;
  duration_seconds: number;
  start_time: string;
  end_time: string;
  average_blob_base_fee?: string;
  average_blob_base_fee_wei?: string;
  median_blob_base_fee?: string;
  median_blob_base_fee_wei?: string;
  p95_blob_base_fee?: string;
  p95_blob_base_fee_wei?: string;
  total_blobs: number;
  total_blob_gas_used: number;
  average_utilization: string;
  total_cost_eth?: string;
  total_cost_wei?: string;
  unique_senders: number;
  /** Blocks indexed within the window. Absent on older backends. */
  total_blocks?: number;
  /** Blocks in the window with blob gas usage above target. Absent on older backends. */
  blocks_above_target?: number;
}

export interface BackendStatsWindowsResponse {
  network_id: number;
  network_name: string;
  generated_at: string;
  windows: BackendStatsWindow[];
}

// Backend StatusResponse - matches api.StatusResponse from swagger
export interface BackfillStatus {
  active: boolean;
  start_block: number;
  current_block: number;
  target_block: number;
  remaining_blocks: number;
  progress_percent: number;
  updated_at: string;
  completed_at?: string;
}

export interface StatusResponse {
  chain_id: number;
  network_name: string;
  last_indexed_block: number;
  indexer_version: string;
  uptime: string;
  /** Timestamp of the last indexed block. */
  last_indexed_time: string;
  /** Absent on older backends. */
  current_chain_head?: number;
  /** Absent on older backends. */
  earliest_indexed_block?: number;
  /** Absent on older backends. */
  latest_indexed_block?: number;
  indexer_lag_blocks?: number;
  last_indexed_at?: string;
  chain_head_updated_at?: string;
  websocket_freshness_at?: string;
  backfill?: BackfillStatus;
}

// Backend network entry - matches an item from GET /networks.
// Carries per-network indexer status; the selector only needs chain_id + name.
export interface BackendNetwork {
  chain_id: number;
  /** Lowercase network identifier used as the `network` query param (e.g. "mainnet"). */
  name: string;
  // Optional presentation fields. The backend does not send these yet; when it
  // starts to, the selector picks them up automatically (see useNetwork's
  // transform). Add further optional fields here and thread them the same way.
  /** Human-friendly label. Falls back to a title-cased `name` when absent. */
  display_name?: string;
  /** Network logo (URL or public path). No icon is shown when absent. */
  icon?: string;
  last_indexed_block?: number;
  current_chain_head?: number;
  indexer_lag_blocks?: number;
  last_indexed_at?: string;
  chain_head_updated_at?: string;
  websocket_freshness_at?: string;
}

// Frontend network option (transformed for the header selector).
export interface Network {
  /** Display label, e.g. "Mainnet". */
  name: string;
  /** Value sent as the `network` query param, e.g. "mainnet". */
  apiParam: string;
  /** Optional logo. Absent until the backend supplies one via GET /networks. */
  icon?: string;
}

// ---- Chart Data Types ----

export type BackendChartRange = '1h' | '24h' | '7d' | '30d' | 'all';
export type BackendChartGranularity = 'auto' | 'block' | 'minute' | 'hour' | 'day';

export interface BackendBlobMarketChartPoint {
  timestamp: string;
  label?: string;
  start_block?: number;
  end_block?: number;
  average_blob_base_fee_gwei: string;
  median_blob_base_fee_gwei: string;
  p95_blob_base_fee_gwei: string;
  blob_count: number;
  blob_gas_used: number;
  blob_gas_target: number;
  blob_gas_limit?: number;
  average_utilization: string;
  total_cost_wei: string;
  unique_senders: number;
}

export interface BackendBlobMarketChartSummary {
  current_base_fee_gwei: string;
  average_blob_base_fee_gwei: string;
  median_blob_base_fee_gwei: string;
  p95_blob_base_fee_gwei: string;
  total_blobs: number;
  total_blob_gas_used: number;
  average_utilization: string;
  total_cost_wei: string;
  unique_senders: number;
}

export interface BackendBlobMarketChartResponse {
  network_id: number;
  network_name: string;
  range: BackendChartRange | string;
  granularity: Exclude<BackendChartGranularity, 'auto'> | string;
  bucket_seconds: number;
  start_time: string;
  end_time: string;
  generated_at: string;
  points: BackendBlobMarketChartPoint[];
  summary: BackendBlobMarketChartSummary;
}

export interface BackendAttributionUsageSeries {
  key: string;
  name: string;
  category: string;
  address?: string;
}

export interface BackendAttributionUsageValue {
  blob_count: number;
  total_cost_wei: string;
  blob_gas_used: number;
}

export interface BackendAttributionUsagePoint {
  timestamp: string;
  start_block?: number;
  end_block?: number;
  values: Record<string, BackendAttributionUsageValue>;
}

export interface BackendAttributionUsageShare {
  key: string;
  name: string;
  category: string;
  blob_count: number;
  total_cost_wei: string;
  blob_share_percent: number;
  spend_share_percent: number;
}

export interface BackendAttributionUsageSummary {
  total_blobs: number;
  total_cost_wei: string;
  shares: BackendAttributionUsageShare[];
}

export interface BackendAttributionUsageChartResponse {
  network_id: number;
  network_name: string;
  range: BackendChartRange | string;
  granularity: Exclude<BackendChartGranularity, 'auto'> | string;
  bucket_seconds: number;
  start_time: string;
  end_time: string;
  generated_at: string;
  series: BackendAttributionUsageSeries[];
  points: BackendAttributionUsagePoint[];
  summary: BackendAttributionUsageSummary;
}

export interface BackendCostComparisonChartPoint {
  timestamp: string;
  blob_count: number;
  blob_bytes: number;
  blob_cost_wei: string;
  calldata_equivalent_cost_wei: string;
  savings_wei: string;
  savings_percent: number;
  average_execution_base_fee_wei?: string;
}

export interface BackendCostComparisonModel {
  calldata_gas_per_byte: number;
  blob_size_bytes: number;
  description: string;
}

export interface BackendCostComparisonSummary {
  blob_cost_wei: string;
  calldata_equivalent_cost_wei: string;
  savings_wei: string;
  savings_percent: number;
}

export interface BackendCostComparisonChartResponse {
  network_id: number;
  network_name: string;
  range: BackendChartRange | string;
  granularity: Exclude<BackendChartGranularity, 'auto'> | string;
  bucket_seconds: number;
  start_time: string;
  end_time: string;
  generated_at: string;
  model: BackendCostComparisonModel;
  points: BackendCostComparisonChartPoint[];
  summary: BackendCostComparisonSummary;
}

export interface BackendBlobTipsChartValue {
  blob_count: number;
  average_priority_fee_gwei: string;
  max_priority_fee_gwei: string;
}

export interface BackendBlobTipsChartPoint {
  timestamp: string;
  start_block?: number;
  end_block?: number;
  /** Blobs in the bucket with a recorded priority fee. */
  blob_count: number;
  average_priority_fee_gwei: string;
  median_priority_fee_gwei: string;
  p95_priority_fee_gwei: string;
  max_priority_fee_gwei: string;
  values: Record<string, BackendBlobTipsChartValue>;
}

export interface BackendBlobTipsChartShare {
  key: string;
  name: string;
  category: string;
  blob_count: number;
  blob_share_percent: number;
  average_priority_fee_gwei: string;
  max_priority_fee_gwei: string;
}

export interface BackendBlobTipsChartSummary {
  /** Every blob in the range, priced or not. */
  total_blobs: number;
  /** Blobs with a recorded priority fee, the population behind every fee figure. */
  priced_blobs: number;
  average_priority_fee_gwei: string;
  median_priority_fee_gwei: string;
  p95_priority_fee_gwei: string;
  max_priority_fee_gwei: string;
  shares: BackendBlobTipsChartShare[];
}

export interface BackendBlobTipsChartResponse {
  chain_id: number;
  network_name: string;
  range: BackendChartRange | string;
  granularity: Exclude<BackendChartGranularity, 'auto'> | string;
  bucket_seconds: number;
  start_time: string;
  end_time: string;
  generated_at: string;
  series: BackendAttributionUsageSeries[];
  points: BackendBlobTipsChartPoint[];
  summary: BackendBlobTipsChartSummary;
}

export interface BaseFeeDataPoint {
  timestamp: number;
  label: string;
  baseFeeGwei: number;
  blockNumber?: number;
}

export interface GasUtilizationDataPoint {
  timestamp: number;
  label: string;
  blockNumber: number;
  blobGasUsed: number;
  targetGas: number;
  maxGas: number;
  blobCount: number;
  utilizationPct: number;
}

export interface BlobUsageDataPoint {
  timestamp: number;
  label: string;
  total: number;
  [seriesKey: string]: string | number;
}

export interface BlobUsageSeries {
  key: string;
  name: string;
  category: string;
  address?: string;
}

export interface CostComparisonDataPoint {
  timestamp: number;
  label: string;
  blobCostEth: number;
  calldataEquivEth: number;
  savingsPct: number;
}

export interface BlobTipSeriesValue {
  blobCount: number;
  averageGwei: number;
  maxGwei: number;
}

/** One tip chart bucket; fees are gwei per execution gas. */
export interface BlobTipDataPoint {
  timestamp: number;
  label: string;
  blockNumber?: number;
  /** Blobs in the bucket with a recorded priority fee. */
  blobCount: number;
  averageGwei: number;
  medianGwei: number;
  p95Gwei: number;
  maxGwei: number;
  /** Per-series values keyed by series key; charts read them via `values.<key>.<field>`. */
  values: Record<string, BlobTipSeriesValue>;
}

export interface BlobTipShare {
  key: string;
  name: string;
  category: string;
  blobCount: number;
  blobSharePercent: number;
  averageGwei: number;
  maxGwei: number;
}

export interface BlobTipSummary {
  totalBlobs: number;
  pricedBlobs: number;
  averageGwei: number;
  medianGwei: number;
  p95Gwei: number;
  maxGwei: number;
  /** Ordered like the chart series: most blobs first, then highest bid. */
  shares: BlobTipShare[];
}

export interface FeeMarketIndicators {
  currentBaseFeeGwei: number;
  averageBaseFeeGwei: number;
  feeRatio: number;
  pendingBlobCount: number;
  recentBaseFeeSparkline: number[];
}

export type Granularity = 'block' | 'minute' | 'hour' | 'day';

export interface RollingWindowDataPoint {
  window: RollingWindowKey | string;
  label: string;
  durationSeconds: number;
  startTimestamp: number;
  endTimestamp: number;
  averageBaseFeeGwei: number;
  medianBaseFeeGwei: number;
  p95BaseFeeGwei: number;
  totalBlobs: number;
  totalBlobGasUsed: number;
  averageUtilizationPct: number;
  totalCostEth: number;
  uniqueSenders: number;
  /** Blocks indexed within the window. Absent on older backends. */
  totalBlocks?: number;
  /** Blocks in the window with blob gas usage above target. Absent on older backends. */
  blocksAboveTarget?: number;
}

export interface ChartDataset {
  baseFee: BaseFeeDataPoint[];
  gasUtilization: GasUtilizationDataPoint[];
  blobUsage: BlobUsageDataPoint[];
  blobUsageSeries: BlobUsageSeries[];
  costComparison: CostComparisonDataPoint[];
  blobTips: BlobTipDataPoint[];
  blobTipSeries: BlobUsageSeries[];
  /** Null when the tips endpoint returned nothing (older backend, or a failed request). */
  blobTipSummary: BlobTipSummary | null;
  rollingWindows: RollingWindowDataPoint[];
  selectedWindow: RollingWindowDataPoint | null;
  indicators: FeeMarketIndicators;
  granularity: Granularity;
  recentBlockCount: number;
  chartRangeLabel: string;
  coverageLabel: string;
  rollingCoverageLabel: string;
  /** Coverage caption for the fee and utilization charts (blob-market buckets). */
  blockCoverageLabel: string;
  /** Coverage caption for the blob usage chart (attribution-usage buckets). */
  blobUsageCoverageLabel: string;
  /** Coverage caption for the cost savings chart (cost-comparison buckets). */
  costComparisonCoverageLabel: string;
  /** Coverage caption for the tip charts (blob-tips buckets). */
  blobTipsCoverageLabel: string;
}

// ---- Blob market records ----
//
// The backend has no dedicated records endpoint yet, so these shapes are
// derived client-side from the pricing, rolling-window, stats, and
// attribution endpoints (see src/lib/records.ts). When a /records endpoint
// ships, its response should be mapped onto BlobRecords so the page and
// components below it stay unchanged.

// Backend historical records response. Matches GET /records in
// blob-indexer-api (a-thomas-22/blob-indexer-api PR 316).
export interface BackendBlobStreakRun {
  length: number;
  start_block: number;
  end_block: number;
  start_timestamp: string;
  end_timestamp: string;
}

export interface BackendBlobStreakBoard {
  /** Run ending at the last indexed block; null when that block does not qualify. */
  current: BackendBlobStreakRun | null;
  /** Longest runs, sorted by length desc, then end_block desc. */
  top: BackendBlobStreakRun[];
}

export interface BackendBlobFeePeak {
  block_number: number;
  timestamp: string;
  blob_base_fee: string;
  blob_base_fee_gwei: string;
  blob_count: number;
}

export interface BackendBusiestHour {
  /** Start of the UTC hour bucket, ISO-8601. */
  hour_start: string;
  blob_count: number;
  total_cost_wei: string;
}

export interface BackendBusiestDay {
  /** Start of the UTC day bucket, ISO-8601. */
  day_start: string;
  blob_count: number;
  total_cost_wei: string;
}

export interface BackendUtilizationDay {
  day_start: string;
  /** Mean per-block blob utilization over the day. */
  average_utilization_percent: number;
  block_count: number;
  blob_count: number;
  blocks_at_max: number;
  blocks_above_target: number;
}

export interface BackendExpensiveBlock {
  block_number: number;
  timestamp: string;
  blob_count: number;
  blob_base_fee: string;
  blob_base_fee_gwei: string;
  /** The block's total blob spend in wei. */
  total_cost_wei: string;
}

export interface BackendRecordTopSpender {
  address: string;
  /** Known rollup name; absent when the address is unattributed. */
  user_attribution?: string;
  blob_count: number;
  total_cost_wei: string;
}

export interface BackendBlobRecordsResponse {
  network_id: number;
  network_name: string;
  generated_at: string;
  /** Streaks of consecutive blocks that used every available blob slot. */
  full_block_streaks: BackendBlobStreakBoard;
  /** Streaks of consecutive blocks with blob gas usage above target. */
  above_target_streaks: BackendBlobStreakBoard;
  /** Streaks of consecutive blocks carrying no blobs at all. */
  drought_streaks: BackendBlobStreakBoard;
  /** Streaks of consecutive blocks strictly below the blob gas target. */
  below_target_streaks: BackendBlobStreakBoard;
  /** Highest blob base fee blocks ever indexed, highest first. */
  base_fee_peaks: BackendBlobFeePeak[];
  /** Blocks that burned the most on blob fees, priciest first. */
  most_expensive_blocks: BackendExpensiveBlock[];
  /** Busiest UTC hours by blob count ever indexed, busiest first. */
  busiest_hours: BackendBusiestHour[];
  /** Busiest UTC days by blob count ever indexed, busiest first. */
  busiest_days: BackendBusiestDay[];
  /** UTC days with the highest mean blob utilization, highest first. */
  highest_utilization_days: BackendUtilizationDay[];
  /** Largest all-history blob spenders by address. */
  top_spenders: BackendRecordTopSpender[];
}

/** One historical streak run (frontend shape). */
export interface StreakRun {
  length: number;
  startBlock: number;
  endBlock: number;
  endTimestamp: string;
}

/** Historical streak leaderboard for one streak kind. */
export interface StreakLeaderboard {
  /** Run ending at the last indexed block; null when the tip does not qualify. */
  current: StreakRun | null;
  /** Longest runs, best first. */
  top: StreakRun[];
}

/** One all-time base fee peak (frontend shape). */
export interface FeePeak {
  blockNumber: number;
  timestamp: string;
  feeGwei: number;
  blobCount: number;
}

/** One all-time priciest block by total blob spend (frontend shape). */
export interface ExpensiveBlock {
  blockNumber: number;
  timestamp: string;
  totalCostWei: string;
  blobCount: number;
}

/** One all-time busiest UTC hour (frontend shape). */
export interface BusiestHour {
  hourStart: string;
  blobCount: number;
  totalCostWei: string;
}

/** One all-time busiest UTC day (frontend shape). */
export interface BusiestDay {
  dayStart: string;
  blobCount: number;
  totalCostWei: string;
}

/** One all-time highest mean utilization UTC day (frontend shape). */
export interface UtilizationDay {
  dayStart: string;
  averageUtilizationPercent: number;
  blockCount: number;
  blobCount: number;
}

/** One attributed entity in the spend ranking. */
export interface SpenderRecord {
  key: string;
  name: string;
  category: string;
  totalCostWei: string;
  spendSharePercent: number;
  blobCount: number;
}

/** Progress of one attributed entity toward its next round blob-count milestone. */
export interface RollupMilestone {
  key: string;
  name: string;
  category: string;
  blobCount: number;
  blobSharePercent: number;
  nextMilestone: number;
  remainingToMilestone: number;
  /** Percent of the way from zero to nextMilestone, in [0, 100). */
  progressPercent: number;
}

export interface AllTimeTotalsRecord {
  totalBlobs: number;
  averageBaseFee: string;
}

/**
 * All records shown on /records. The leaderboard sections come from GET
 * /records; the spend ranking and milestones from all-time attribution
 * shares; the totals from /stats. A section that is empty (a board with no
 * runs, an empty list) simply renders no card.
 */
export interface BlobRecords {
  fullBlockStreaks: StreakLeaderboard;
  aboveTargetStreaks: StreakLeaderboard;
  belowTargetStreaks: StreakLeaderboard;
  feePeaks: FeePeak[];
  expensiveBlocks: ExpensiveBlock[];
  busiestHours: BusiestHour[];
  busiestDays: BusiestDay[];
  /**
   * UTC days ranked by total blob spend, derived from the all-time
   * attribution day buckets rather than GET /records.
   */
  priciestDays: BusiestDay[];
  utilizationDays: UtilizationDay[];
  /** Attributed entities ranked by total blob spend, biggest first. */
  topSpenders: SpenderRecord[];
  allTime: AllTimeTotalsRecord;
  milestones: RollupMilestone[];
}

// ---- Search ----

/** A navigable destination parsed from a search query. */
export type SearchTarget =
  | { kind: 'block'; blockNumber: string }
  | { kind: 'address'; address: string }
  | { kind: 'transaction'; txHash: string }
  | { kind: 'blob'; versionedHash: string };

// Backend SearchMatchResponse - matches api.SearchMatchResponse from swagger.
// `type` discriminates which of the remaining fields are populated;
// block_number is omitted on matches still pending in the mempool.
export interface SearchMatchResponse {
  type: 'block' | 'transaction' | 'blob' | 'address' | 'rollup';
  block_number?: number;
  tx_hash?: string;
  versioned_hash?: string;
  address?: string;
  user_attribution?: string;
  name?: string;
  addresses?: string[];
}

// ---- Rollup head-to-head comparison (/vs/[a]/[b]) ----

/** How a comparison row's raw values should be rendered. */
export type VsMetricFormat = 'count' | 'percent' | 'eth' | 'cost';

/** Which side of the matchup a row or the overall result favors. */
export type VsWinner = 'a' | 'b' | 'tie';

/**
 * One metric row of the battle card. Raw values are numeric strings: plain
 * numbers for count/percent formats, integer wei for eth/cost formats, so
 * they survive serialization and BigInt comparison without precision loss.
 *
 * `detail` carries a metric that is fully derived from the primary one
 * (blob share from blob count, spend share from ETH spent, per-blob cost
 * from per-MB cost) and therefore always shares its winner; it is shown as
 * context but never scored as a separate contest.
 */
export interface VsComparisonRow {
  key: string;
  label: string;
  format: VsMetricFormat;
  /** Whether a higher or a lower value wins this row. */
  betterDirection: 'higher' | 'lower';
  a: string;
  b: string;
  winner: VsWinner;
  detail?: {
    format: VsMetricFormat;
    /** Short suffix rendered after the value, e.g. "share" or "per blob". */
    label: string;
    a: string;
    b: string;
  };
}

/** Full matchup result: per-metric rows plus the overall verdict. */
export interface VsComparison {
  rows: VsComparisonRow[];
  rowWins: { a: number; b: number };
  overall: VsWinner;
}

// ---- Block builders ----

/**
 * Windows the builder endpoints aggregate over. Unlike the chart ranges there
 * is no 'all': the backend rejects it with a 400.
 */
export type BuilderRange = '1h' | '24h' | '7d' | '30d';

/** Inclusive-exclusive time span the reported numbers cover. */
export interface BackendBuilderWindow {
  from: string;
  to: string;
}

/**
 * Totals across the window. These count only blocks that have a builder row,
 * so until the backfill reaches a range they read lower than the blob market
 * chart for the same window.
 */
export interface BackendBuilderTotals {
  blocks: number;
  blob_blocks: number;
  blobs: number;
}

/** Payment from the builder to the proposer, in wei with an ETH companion. */
export interface BackendBuilderProposerPayment {
  median: string;
  median_eth: string;
  total: string;
  total_eth: string;
}

/**
 * Priority fee distribution across the blob transactions this builder
 * included, in wei per execution gas with gwei companions.
 */
export interface BackendBuilderTipStats {
  tx_count: number;
  min: string;
  min_gwei: string;
  p10: string;
  p10_gwei: string;
  p50: string;
  p50_gwei: string;
  p90: string;
  p90_gwei: string;
}

/**
 * Wait from our node first seeing a blob transaction pending to the slot start
 * of the block that included it. Only transactions seen pending first have a
 * sample, and values can be negative (see `BlobResponse.time_to_inclusion_ms`).
 */
export interface BackendBuilderInclusionStats {
  sample_count: number;
  p50: number;
  p90: number;
}

/**
 * Pending blob transactions our node held at the slot start that the builder
 * did not include. Null when no block of this builder was indexed live, so no
 * snapshot exists. "Eligible skipped" is what our mempool saw, never proof the
 * builder rejected anything: its mempool is not ours.
 */
export interface BackendBuilderCandidateStats {
  snapshot_blocks: number;
  blocks_with_eligible_skipped: number;
  eligible_skipped_txs: number;
  eligible_skipped_blobs: number;
  eligible_skipped_max_tip?: string;
  eligible_skipped_max_tip_gwei?: string;
}

/** One builder's aggregated stats over the requested window. */
export interface BackendBuilderStats {
  key: string;
  name: string;
  /**
   * False when the key was derived rather than recognized: an `extra:` prefix
   * means it came from the block's extra data, `addr:` from the fee recipient.
   */
  known: boolean;
  fee_recipients: string[];
  blocks: number;
  blob_blocks: number;
  blobs: number;
  full_blocks: number;
  block_share_percent: number;
  blob_share_percent: number;
  avg_blobs_per_blob_block: number;
  mev_boost_blocks: number;
  proposer_payment_wei: BackendBuilderProposerPayment | null;
  tip: BackendBuilderTipStats | null;
  time_to_inclusion_ms: BackendBuilderInclusionStats | null;
  candidates: BackendBuilderCandidateStats | null;
}

/** Envelope shared by the builder list and detail endpoints. */
export interface BackendBuilderEnvelope {
  chain_id: number;
  network_name?: string;
  range: BuilderRange | string;
  window: BackendBuilderWindow;
  totals: BackendBuilderTotals;
  generated_at: string;
}

/** The /builders leaderboard: every builder with a block in the window. */
export interface BackendBuildersResponse extends BackendBuilderEnvelope {
  builders: BackendBuilderStats[];
}

/** Median time to inclusion for one row of a builder's detail page. */
export interface BackendBuilderInclusionP50 {
  sample_count: number;
  p50: number;
}

/** One sender whose blobs this builder included. */
export interface BackendBuilderUserRow {
  key: string;
  name?: string;
  is_entity: boolean;
  blobs: number;
  tx_count: number;
  share_within_builder_percent: number;
  share_overall_percent: number;
  /**
   * share_within_builder_percent divided by share_overall_percent: 1 is
   * neutral, above 1 means this builder carries more of the sender's blobs
   * than the network does. Null when the sender has no overall share.
   */
  inclusion_index: number | null;
  tip_p50?: string;
  tip_p50_gwei?: string;
  time_to_inclusion_ms: BackendBuilderInclusionP50 | null;
}

/** One sender whose eligible pending blob transactions the builder left out. */
export interface BackendBuilderSkippedRow {
  key: string;
  name?: string;
  is_entity: boolean;
  txs: number;
  blobs: number;
  max_tip?: string;
  max_tip_gwei?: string;
  p50_tip?: string;
  p50_tip_gwei?: string;
}

/** One block built by this builder, newest first. */
export interface BackendBuilderRecentBlock {
  number: number;
  timestamp: string;
  blob_count: number;
  blob_params_max?: number;
  proposer_payment_wei?: string;
  /** Whether our node held a candidate snapshot for this block's slot. */
  candidate_snapshot: boolean;
  eligible_skipped_txs?: number;
  eligible_skipped_max_tip?: string;
}

/** One builder's detail view: the shared envelope plus its own breakdowns. */
export interface BackendBuilderDetailResponse extends BackendBuilderEnvelope {
  builder: BackendBuilderStats;
  users: BackendBuilderUserRow[];
  skipped: BackendBuilderSkippedRow[];
  /**
   * The oldest candidate observation still stored inside the window, and so
   * the instant from which the `skipped` rows cover anything. The rows are
   * rebuilt from per-transaction candidate detail the indexer keeps for a
   * limited time, while `candidates` on the builder sums permanent per-block
   * aggregates, so over a long range the rows can describe only part of the
   * window and the two are not expected to add up. Null when the window
   * holds no candidate detail at all.
   */
  skipped_detail_from: string | null;
  recent_blocks: BackendBuilderRecentBlock[];
}

export interface BackendBuilderShareSeries {
  key: string;
  name: string;
  known: boolean;
}

export interface BackendBuilderShareValue {
  blocks: number;
  blobs: number;
}

/** One bucket. Every series has a value here, zero-filled when idle. */
export interface BackendBuilderSharePoint {
  timestamp: string;
  start_block?: number;
  end_block?: number;
  blocks: number;
  blobs: number;
  values: Record<string, BackendBuilderShareValue>;
}

export interface BackendBuilderShareChartShare {
  key: string;
  name: string;
  known: boolean;
  blocks: number;
  blobs: number;
  block_share_percent: number;
  blob_share_percent: number;
}

export interface BackendBuilderShareChartSummary {
  total_blocks: number;
  total_blobs: number;
  shares: BackendBuilderShareChartShare[];
}

/** Builder share over time. The long tail is grouped under the key `other`. */
export interface BackendBuilderShareChartResponse {
  chain_id: number;
  network_name: string;
  range: BuilderRange | string;
  granularity: Exclude<BackendChartGranularity, 'auto'> | string;
  bucket_seconds: number;
  start_time: string;
  end_time: string;
  generated_at: string;
  series: BackendBuilderShareSeries[];
  points: BackendBuilderSharePoint[];
  summary: BackendBuilderShareChartSummary;
}

/**
 * Builder attribution for a single block. Omitted for blocks indexed before
 * the feature shipped and not yet backfilled.
 */
export interface BlockBuilderResponse {
  key: string;
  name: string;
  /** False when the key was derived from extra data or the fee recipient. */
  known: boolean;
  fee_recipient: string;
  extra_data: string;
  extra_data_text?: string;
  tx_count: number;
  proposer_payment_wei?: string;
  proposer_payment_eth?: string;
  proposer_payment_to?: string;
  /** Whether our node held a candidate snapshot for this block's slot. */
  candidate_snapshot: boolean;
  pending_candidate_txs?: number;
  eligible_skipped_txs?: number;
  eligible_skipped_blobs?: number;
  eligible_skipped_max_tip?: string;
  eligible_skipped_max_tip_gwei?: string;
}

/**
 * Why a pending blob transaction our node held was not included in the block.
 * Everything but `eligible` explains the omission; `eligible` means we could
 * see no reason, which is still not proof the builder saw the transaction.
 */
export type BlobInclusionCandidateReason =
  | 'eligible'
  | 'too_recent'
  | 'nonce_gap'
  | 'priced_out_blob_fee'
  | 'priced_out_exec_fee'
  | 'no_room';

/**
 * One pending blob transaction our node held at a block's slot start, with why
 * it was or was not a plausible candidate for that block.
 */
export interface BlobInclusionCandidateResponse {
  tx_hash: string;
  from_address: string;
  user_attribution?: string;
  nonce?: number;
  blob_count: number;
  max_priority_fee_per_gas?: string;
  max_priority_fee_per_gas_gwei?: string;
  max_fee_per_gas?: string;
  max_fee_per_gas_gwei?: string;
  max_fee_per_blob_gas?: string;
  max_fee_per_blob_gas_gwei?: string;
  first_seen_at: string;
  reason: BlobInclusionCandidateReason;
}

/**
 * The REST block endpoint's payload: the live block shape plus the candidate
 * snapshot, which only that endpoint serves (the WebSocket never sends it).
 */
export type BlockDetailResponse = NewBlockData & {
  candidates: BlobInclusionCandidateResponse[];
};

// ---- Blob inclusion timeline ----

/**
 * One block on a transaction's inclusion timeline: who built it and how full
 * its blob space was. The occupancy fields and the builder are each omitted
 * when their row is missing (a builder backfill that has not reached the
 * height, or a reorg rewrite in flight).
 */
export interface BlobInclusionBlockResponse {
  block_number: number;
  block_timestamp: string;
  /** How many blobs the block carried, against the most it could have. */
  blob_count?: number;
  max_blobs?: number;
  /** The block's blob base fee in wei: what a priced_out_blob_fee miss was measured against. */
  blob_base_fee?: string;
  blob_base_fee_gwei?: string;
  builder?: BlockBuilderResponse;
}

/**
 * A block that arrived while the transaction was pending in our node's pool
 * and did not include it, with the reason the indexer classified the miss
 * under at the time. Only `eligible` says anything about the builder, and
 * only that the transaction was visible to our node and not included.
 */
export interface BlobInclusionSkippedBlockResponse extends BlobInclusionBlockResponse {
  /**
   * How long the transaction had been pending when this block was produced:
   * block_timestamp minus first_seen_at. Signed like time_to_inclusion_ms.
   * Omitted when first_seen_at is unknown.
   */
  waited_ms?: number;
  reason: BlobInclusionCandidateReason;
}

/** The block that finally carried the transaction. */
export interface BlobInclusionIncludedBlockResponse extends BlobInclusionBlockResponse {
  /** Beacon slot of the block. Omitted for networks without a configured beacon genesis. */
  slot?: number;
  /** Position of the transaction within the block. Omitted for older rows. */
  tx_index?: number;
}

/**
 * The blocks a transaction waited through. Only blocks the indexer saw arrive
 * live classified their pending pool, so `snapshot_blocks` is the most that
 * can appear in `skipped`; a gap is not evidence that a block included
 * nothing.
 */
export interface BlobInclusionWindowResponse {
  /**
   * The first block produced after the transaction was first seen (or the
   * first block that recorded it as a candidate, whichever is earlier).
   */
  from_block: number;
  /**
   * The block before inclusion, or the newest indexed block while pending.
   * Below from_block when no block has been produced in the wait yet.
   */
  to_block: number;
  /** How many indexed blocks lie in the window. */
  blocks: number;
  /** How many of them classified their pending pool. */
  snapshot_blocks: number;
}

/**
 * The `/blob/{txHash}/inclusion` payload: how long a blob transaction waited
 * for a block and which blocks passed it by while it did.
 */
export interface BlobInclusionResponse {
  chain_id: number;
  network_name?: string;
  tx_hash: string;
  confirmed: boolean;
  /** Same fields and omissions as on the blob row itself. */
  first_seen_at?: string;
  time_to_inclusion_ms?: number;
  /** Null while the transaction is pending. */
  included: BlobInclusionIncludedBlockResponse | null;
  /**
   * Null only when nothing bounds the wait: the transaction was never seen
   * pending and no block recorded it as a candidate.
   */
  window: BlobInclusionWindowResponse | null;
  /**
   * Every block that recorded the transaction as a candidate and left it out,
   * and those whose reason was `eligible`. Both cover the whole retained
   * history even when `skipped` is truncated.
   */
  skipped_blocks: number;
  eligible_skipped_blocks: number;
  /**
   * Those blocks oldest first, capped at the 500 most recent. When the cap
   * cuts the list, `skipped_truncated` is true and the blocks left out are the
   * oldest, between window.from_block and the first listed entry. Empty when
   * the transaction was included from history or its rows have been pruned.
   */
  skipped: BlobInclusionSkippedBlockResponse[];
  skipped_truncated: boolean;
}

// ---- Blob replacements ----

/**
 * One fee-bump replacement: a pending blob transaction our node saw superseded
 * by another from the same sender at the same nonce.
 */
export interface BlobReplacementResponse {
  chain_id: number;
  network_name?: string;
  replaced_tx_hash: string;
  replacement_tx_hash: string;
  from_address: string;
  nonce: number;
  replaced_at: string;
  replaced_max_priority_fee_per_gas?: string;
  replaced_max_priority_fee_per_gas_gwei?: string;
  replaced_max_fee_per_blob_gas?: string;
  replaced_max_fee_per_blob_gas_gwei?: string;
  replaced_first_seen_at?: string;
  replacement_max_priority_fee_per_gas?: string;
  replacement_max_priority_fee_per_gas_gwei?: string;
  replacement_max_fee_per_blob_gas?: string;
  replacement_max_fee_per_blob_gas_gwei?: string;
}

/** Downtime recorded on one UTC day. */
export interface ArchiveDayUptime {
  /** YYYY-MM-DD, UTC. */
  date: string;
  /** Null when the monitor's history does not reach back this far. */
  downSeconds: number | null;
}

/** Archive requests through the public beacon host on one UTC day. */
export interface ArchiveDayUsage {
  /** YYYY-MM-DD, UTC. The last day is still in progress. */
  date: string;
  requests: number;
  bytes: number;
  /** Requests answered by the CDN without reaching the archive. */
  cachedRequests: number;
}

/** Indexed blobs compared with the blob archive, from GET /archive/audit. */
export interface ArchiveAudit {
  total_blobs: number;
  /** Blobs looked up in the archive so far, oldest first. */
  checked_blobs: number;
  /** Blobs indexed without a versioned hash, which cannot be looked up. */
  unverifiable_blobs: number;
  missing_blobs: number;
  missing: { block_number: number; slot: number; versioned_hash: string }[];
  updated_at: string;
}

/** Each field is null when its source is not configured or did not answer. */
export interface ArchiveMetrics {
  slotsBehind: number | null;
  uptime: { week: number; month: number; days: ArchiveDayUptime[] } | null;
  usage: ArchiveDayUsage[] | null;
}
