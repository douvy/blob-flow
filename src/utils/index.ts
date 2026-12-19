/**
 * Utility functions for the application
 */
import { getAddress } from 'viem';
import { BackendAttributionUsageShare, BlobResponse, Network, SearchTarget } from '@/types';
import {
  ATTRIBUTION_CONTRIBUTING_URL,
  ATTRIBUTION_REPO_URL,
  DEFAULT_NETWORK,
  NETWORKS,
  SECONDS_PER_BLOCK,
} from '@/constants';
import { SERIES_COLOR_PALETTE, SERIES_CATEGORY_NEUTRALS } from '@/constants/chartTheme';
import { DATA_COMPARISONS } from '@/constants/dataComparisons';
import { ENTITY_ICONS, EntityIcon } from '@/constants/entityIcons.generated';

// The indexer sends blob-list entity names verbatim, which is what the
// generated map is keyed by. These short forms predate that and only exist
// so older cached responses keep their logos.
const ATTRIBUTION_NAME_ALIASES: Record<string, string> = {
  arbitrum: 'arbitrum one',
  optimism: 'op mainnet',
  zksync: 'zksync era',
};

const MAINNET_SETTLEMENT = 'eip155-1';

const SETTLEMENT_TESTNET_LABELS: Record<string, string> = {
  'eip155-11155111': 'Sepolia',
};

function lookupEntityIcon(name: string): EntityIcon | undefined {
  const key = name.trim().toLowerCase();
  return ENTITY_ICONS[key] ?? ENTITY_ICONS[ATTRIBUTION_NAME_ALIASES[key] ?? ''];
}

const BYTES_PER_KIB = 1024;
const BYTES_PER_MIB = BYTES_PER_KIB * 1024;
const BYTES_PER_GIB = BYTES_PER_MIB * 1024;
const BYTES_PER_TIB = BYTES_PER_GIB * 1024;
const BLOB_GAS_PER_BLOB = 131072;
const BYTES_PER_BLOB = 131072;

export function formatNumber(num: number): string {
  return new Intl.NumberFormat().format(num);
}

export function truncateAddress(address: string, length: number = 6): string {
  if (!address) return '';
  return `${address.substring(0, length)}...${address.substring(address.length - 4)}`;
}

/**
 * Explorer URLs come from the backend; only pass through http(s) links so a
 * malformed payload cannot inject javascript: or data: hrefs into anchors.
 */
export function safeExplorerUrl(url?: string): string | undefined {
  if (!url) return undefined;

  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? url : undefined;
  } catch {
    return undefined;
  }
}

// Networks are identified by a short lowercase slug; anything else is not a
// network segment and must never be pasted into a path.
const NETWORK_SEGMENT_PATTERN = /^[a-z0-9-]{1,32}$/;

/**
 * Scope an in-app path to a network. The default network keeps the bare paths
 * (`/blocks`) and every other network is prefixed (`/sepolia/blocks`), so a
 * URL always states which network it shows and can be shared as-is. Query
 * strings and fragments are preserved; anything that is not an in-app path is
 * returned untouched.
 */
export function networkPath(path: string, apiParam?: string): string {
  if (!apiParam || !path.startsWith('/')) return path;

  const network = apiParam.toLowerCase();
  if (network === DEFAULT_NETWORK.apiParam || !NETWORK_SEGMENT_PATTERN.test(network)) {
    return path;
  }

  const [, pathname, suffix] = path.match(/^([^?#]*)(.*)$/) as RegExpMatchArray;
  return `/${network}${pathname === '/' ? '' : pathname}${suffix}`;
}

/**
 * Inverse of networkPath: drop a leading network segment so a path can be
 * re-scoped to another network or matched against the bare routes.
 */
export function stripNetworkPath(path: string, knownNetworks: string[]): string {
  const match = path.match(/^\/([^/?#]+)(.*)$/);
  if (!match) return path;

  const [, firstSegment, rest] = match;
  if (!knownNetworks.includes(decodeURIComponent(firstSegment).toLowerCase())) return path;

  return rest.startsWith('/') ? rest : `/${rest}`;
}

/**
 * Shorten a transaction hash for display, keeping both ends so two hashes
 * stay distinguishable at a glance.
 */
export function truncateTxHash(hash: string): string {
  if (hash.length <= 14) return hash;
  return `${hash.substring(0, 10)}...${hash.substring(hash.length - 4)}`;
}

/**
 * Host of a block explorer URL, so outbound links can name where they go
 * (e.g. "etherscan.io") instead of leaving the destination to guesswork.
 * Returns null for anything safeExplorerUrl rejects.
 */
export function explorerHostLabel(url?: string): string | null {
  const safe = safeExplorerUrl(url);
  if (!safe) return null;

  return new URL(safe).hostname.replace(/^www\./, '');
}

export function getAttributionImageSrc(name: string): string | null {
  return lookupEntityIcon(name)?.src ?? null;
}

/**
 * Brand color sampled from the entity's logo at icon sync time, already
 * lightened to read on the dark chart surface (see scripts/iconColor.mjs).
 * Null for entities with no logo, or a logo with no color (black, white,
 * gray), which callers color from the series palette instead.
 */
export function getAttributionBrandColor(name: string): string | null {
  return lookupEntityIcon(name)?.color ?? null;
}

/**
 * Should this entity's badge get a light disc behind the artwork?
 *
 * Only dark logos drawn on a transparent field qualify: there the backdrop
 * shows through and makes the glyph readable (Linea, ADI Chain). A logo that
 * is dark but opaque, such as Shape's solid black disc, would cover any
 * backdrop, so those are separated from the page by the badge outline
 * instead. Measured at icon sync time; see scripts/iconLegibility.mjs.
 */
export function attributionNeedsLightBackdrop(name: string): boolean {
  return lookupEntityIcon(name)?.needsLightBackdrop ?? false;
}

/**
 * Testnet label implied by the network the data was fetched from. Unknown
 * senders carry no settlement of their own, but everything shown under a
 * testnet network is testnet activity, so their placeholder badges take the
 * network's name instead of going unmarked.
 */
function getNetworkTestnetLabel(network?: Network): string | null {
  if (!network || network.apiParam === NETWORKS.MAINNET.apiParam) {
    return null;
  }
  return network.name;
}

/**
 * Human label of the entity's testnet, or null for mainnet entities. Lets
 * badges flag testnet logos that would otherwise be indistinguishable from
 * their mainnet counterparts. Senders missing from the registry fall back to
 * the network the data came from, so placeholder initials are marked too.
 */
export function getAttributionTestnetLabel(name: string, network?: Network): string | null {
  const entry = lookupEntityIcon(name);
  if (!entry) {
    return getNetworkTestnetLabel(network);
  }
  if (entry.settlement === MAINNET_SETTLEMENT) {
    return null;
  }
  return SETTLEMENT_TESTNET_LABELS[entry.settlement] ?? 'Testnet';
}

/**
 * Unique testnet labels across a group of entities, for overlapping icon
 * clusters that overlay one shared ribbon instead of stacking per-icon ones.
 */
export function getAttributionTestnetLabels(names: string[], network?: Network): string[] {
  return [
    ...new Set(
      names
        .map((name) => getAttributionTestnetLabel(name, network))
        .filter((label): label is string => label !== null)
    ),
  ];
}

export function getAttributionInitial(name: string): string {
  return name.trim().charAt(0).toUpperCase() || '?';
}

export function getNetworkIconSrc(name?: string | null): string | null {
  return name ? getAttributionImageSrc(name) : null;
}

/**
 * FNV-1a 32-bit. Stable across sessions and page loads so a series keeps its
 * color no matter when or where it renders.
 */
function fnv1aHash(value: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export interface SeriesColorInput {
  key: string;
  category?: string;
}

/**
 * Assign a color to every series without any per-network configuration.
 *
 * Categories listed in SERIES_CATEGORY_NEUTRALS (other, unknown) get their
 * fixed neutral; when no category is provided, a key that itself names a
 * neutral category gets the same treatment, so surfaces without category
 * data (like the top users table) still render "Unknown" as the neutral.
 * Every remaining key is hashed to a preferred palette slot and probes
 * forward to a free one. Keys are processed in sorted order so the result
 * does not depend on backend response ordering.
 *
 * Guarantees, strongest first: colors within one call are distinct while
 * the series count fits the palette; a key always prefers the same slot, so
 * different surfaces usually agree; but after a collision probe the final
 * slot depends on which other keys are present, so two surfaces with
 * different series sets can disagree (unavoidable without a global
 * registry, which is exactly the per-network config this replaces). If
 * there are more series than palette slots, later keys fall back to their
 * hashed slot and reuse a color; identity then rests on the label next to
 * the mark.
 */
export function assignSeriesColors(
  series: ReadonlyArray<SeriesColorInput>
): Record<string, string> {
  const colors: Record<string, string> = {};
  const paletteKeys = new Set<string>();

  for (const { key, category } of series) {
    // An explicit category is authoritative; the key spelling only decides
    // when the caller has no category information.
    const neutral =
      category !== undefined
        ? SERIES_CATEGORY_NEUTRALS[category]
        : SERIES_CATEGORY_NEUTRALS[key];
    if (neutral) {
      colors[key] = neutral;
    } else {
      paletteKeys.add(key);
    }
  }

  const slots = SERIES_COLOR_PALETTE.length;
  const taken = new Set<number>();
  for (const key of [...paletteKeys].sort()) {
    const preferred = fnv1aHash(key) % slots;
    let slot = preferred;
    let probes = 0;
    while (taken.has(slot) && probes < slots) {
      slot = (slot + 1) % slots;
      probes++;
    }
    if (probes === slots) slot = preferred;
    taken.add(slot);
    colors[key] = SERIES_COLOR_PALETTE[slot];
  }

  return colors;
}

/**
 * Normalize an attribution display name to the backend's series key format
 * ("OP Mainnet" to "op_mainnet"), so surfaces that only have names (like the
 * top users table) hash to the same preferred color as the chart series.
 */
export function attributionColorKey(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

const ATTRIBUTION_CHAINS: Record<string, { caip2: string; explorerUrl: string }> = {
  mainnet: { caip2: 'eip155-1', explorerUrl: 'https://etherscan.io' },
  sepolia: { caip2: 'eip155-11155111', explorerUrl: 'https://sepolia.etherscan.io' },
};

/**
 * Block explorer transaction URL for a network, used when the indexer has no
 * row for a hash and therefore no explorer link of its own. Returns null for
 * networks with no known explorer.
 */
export function explorerTxUrl(txHash: string, networkApiParam?: string): string | null {
  const chain = ATTRIBUTION_CHAINS[networkApiParam ?? 'mainnet'];
  return chain ? `${chain.explorerUrl}/tx/${txHash}` : null;
}

/**
 * Prefilled GitHub "new file" URL for suggesting an attribution in the
 * blob-list registry. When a contributor without write access commits the
 * prefilled file, GitHub forks the repo and opens a pull request, so the
 * link doubles as a lightweight PR form.
 *
 * Returns null when the address does not parse: route params are user input,
 * and anything that is not a real address has no place in the template.
 */
export function getAttributionSuggestionUrl(
  address: string,
  networkApiParam?: string
): string | null {
  const chain =
    ATTRIBUTION_CHAINS[networkApiParam ?? 'mainnet'] ?? ATTRIBUTION_CHAINS.mainnet;

  // The registry schema requires checksummed addresses; route params can
  // arrive lowercased, so normalize.
  let checksummedAddress: string;
  try {
    checksummedAddress = getAddress(address);
  } catch {
    return null;
  }

  const template = `# Attribution suggestion for ${checksummedAddress}
# Full schema and evidence rules: ${ATTRIBUTION_CONTRIBUTING_URL}
# 1. Rename this file to match the id field below (entities/<id>.yaml).
# 2. Replace the placeholder entity fields.
# 3. Keep at least one piece of public, durable evidence per address.
schema_version: 1
id: your-entity-id
name: Your Entity Name
category: rollup
status: active
description: One-line description of the entity.
website: https://example.com
chain_refs:
  - caip2: ${chain.caip2}
    relationship: settlement_chain
addresses:
  - submission_chain: ${chain.caip2}
    address: "${checksummedAddress}"
    role: batcher # pick one: batcher, sequencer, proposer, operator, unknown, ...
    label: Your Entity blob submitter
    status: active
    confidence: probable
    valid_from:
      block: 0 # replace with the first block this address submitted blobs in
    valid_to: null
    evidence:
      # Prefer strong public sources: official docs, verified contracts,
      # official repos. An explorer link alone usually only supports
      # probable/inferred confidence.
      - type: analysis
        url: ${chain.explorerUrl}/address/${checksummedAddress}
`;

  const params = new URLSearchParams({
    filename: 'entities/your-entity-id.yaml',
    value: template,
  });
  return `${ATTRIBUTION_REPO_URL}/new/main?${params.toString()}`;
}

/**
 * Builds a twitter.com tweet intent URL prefilled with chart share copy: the
 * chart title, an optional headline stat, and a deep link to the chart page.
 */
export function buildTweetIntentUrl(options: {
  title: string;
  stat?: string | null;
  url: string;
}): string {
  const { title, stat, url } = options;
  const text = stat ? `${title}: ${stat}` : title;
  const params = new URLSearchParams({ text, url });
  return `https://twitter.com/intent/tweet?${params.toString()}`;
}

/**
 * Builds a Farcaster compose URL prefilled with the same chart share copy as
 * the tweet intent. The chart link travels as an embed rather than in the cast
 * body, which is what makes clients unfurl it into a card; the embed parameter
 * is repeatable (embeds[]), so it is appended by hand to keep the brackets
 * literal the way Farcaster documents them.
 */
export function buildFarcasterCastUrl(options: {
  title: string;
  stat?: string | null;
  url: string;
}): string {
  const { title, stat, url } = options;
  const text = stat ? `${title}: ${stat}` : title;
  const params = new URLSearchParams({ text });
  return `https://farcaster.xyz/~/compose?${params.toString()}&embeds[]=${encodeURIComponent(url)}`;
}

/**
 * Filename for an exported chart image: slugged title plus a sortable local
 * timestamp, so repeated captures of the same chart never collide.
 */
export function chartImageFileName(title: string, capturedAt: Date): string {
  const slug =
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'chart';
  const pad = (value: number) => String(value).padStart(2, '0');
  const stamp =
    `${capturedAt.getFullYear()}${pad(capturedAt.getMonth() + 1)}${pad(capturedAt.getDate())}` +
    `-${pad(capturedAt.getHours())}${pad(capturedAt.getMinutes())}`;
  return `blob-flow-${slug}-${stamp}.png`;
}

/**
 * Render an ISO timestamp in the viewer's local timezone, e.g.
 * "Jul 13, 2026, 14:56:35", matching the local-time labels on the charts.
 * Unparseable input is passed through unchanged.
 */
export function formatLocalTimestamp(timestamp: string): string {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return timestamp;

  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
}

export function formatDate(date: Date): string {
  return date.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

/**
 * Formats a wei value to a human-readable string with appropriate units.
 * Fractional wei strings are preserved for aggregate values such as averages.
 */
export function formatWeiToReadable(weiValue: string | number): string {
  const rawWeiValue = normalizeDecimalString(weiValue);
  const wholeWeiValue = rawWeiValue.split('.')[0];
  const wholeWei = BigInt(wholeWeiValue);

  const gweiThreshold = BigInt(1_000_000_000);
  const etherThreshold = BigInt(1_000_000_000_000_000_000);

  if (wholeWei >= etherThreshold) {
    return `${formatDecimalUnits(rawWeiValue, 18)} ETH`;
  }

  if (wholeWei >= gweiThreshold) {
    return `${formatDecimalUnits(rawWeiValue, 9)} Gwei`;
  }

  return `${rawWeiValue} Wei`;
}

export function formatWeiToGwei(weiValue: string | number, maximumFractionDigits = 6): string {
  const rawWeiValue = normalizeDecimalString(weiValue);
  const gweiValue = formatDecimalUnits(rawWeiValue, 9);
  const compact = compactLargeGwei(gweiValue);
  if (compact) return `${compact} Gwei`;
  return `${formatDecimalString(gweiValue, maximumFractionDigits)} Gwei`;
}

export function formatGwei(gweiValue: string | number, maximumFractionDigits = 6): string {
  const rawGweiValue = normalizeDecimalString(gweiValue);
  const compact = compactLargeGwei(rawGweiValue);
  if (compact) return `${compact} Gwei`;
  return `${formatDecimalString(rawGweiValue, maximumFractionDigits)} Gwei`;
}

/**
 * A blob base fee at or above 1 Gwei per blob gas is already 1e9 Gwei, i.e.
 * 1 ETH per blob gas. That never occurs on a real network and only appears
 * when a congested testnet's EIP-4844 fee runs away exponentially. Values
 * this large are unreadable as 20+ digit grouped strings (and the trailing
 * fractional digits are meaningless noise), so we switch to compact
 * scientific notation once the whole-number part reaches this width.
 */
const LARGE_GWEI_INTEGER_DIGITS = 10; // 1e9 Gwei == "1000000000" (10 digits)

/**
 * Render a compact scientific string (no unit) for runaway Gwei magnitudes,
 * e.g. "2.84e22". Returns null when the value is small enough to read in
 * ordinary positional notation, letting callers fall through to their normal
 * decimal formatting. Input must be a normalized non-negative decimal string.
 */
function compactLargeGwei(gweiDecimalString: string): string | null {
  const wholePart = gweiDecimalString.split('.')[0];
  if (wholePart.length < LARGE_GWEI_INTEGER_DIGITS) return null;
  return formatScientific(Number(gweiDecimalString));
}

/**
 * Compact scientific notation with a lowercase exponent, e.g. "2.84e22".
 * Non-finite input falls back to Intl's own rendering ("∞" / "NaN").
 */
export function formatScientific(value: number, maximumFractionDigits = 2): string {
  return new Intl.NumberFormat('en-US', {
    notation: 'scientific',
    maximumFractionDigits,
  })
    .format(value)
    .toLowerCase();
}

/** Gwei magnitude at or above which fee readouts switch to scientific form. */
export const RUNAWAY_GWEI_THRESHOLD = 1e9;

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) {
    return '0 sec';
  }

  if (seconds < 60) {
    return `${Math.round(seconds)} sec`;
  }

  if (seconds < 3600) {
    const minutes = Math.round(seconds / 60);
    return `${minutes} min`;
  }

  const hours = seconds / 3600;
  return `${formatCompactDecimal(hours, 1)} hr`;
}

export function formatPercent(value: number, maximumFractionDigits = 1): string {
  if (!Number.isFinite(value)) {
    return '0%';
  }

  return `${formatCompactDecimal(value, maximumFractionDigits)}%`;
}

export function formatWeiToEth(
  weiValue: string | number,
  compact = false
): string {
  const rawWeiValue = normalizeDecimalString(weiValue);
  const ethValue = formatDecimalUnits(rawWeiValue, 18);

  if (!compact) {
    return `${ethValue} ETH`;
  }

  const ethNumber = Number(ethValue);
  if (ethNumber > 0 && ethNumber < 0.000001) {
    return '<0.000001 ETH';
  }

  const maxDigits = ethNumber < 0.001 ? 6 : 4;
  return `${formatDecimalString(ethValue, maxDigits)} ETH`;
}

export function formatCostEthOrWei(costEthOrWei: string | number): string {
  const rawCost = normalizeDecimalString(costEthOrWei);

  // Decimal inputs are already denominated in ETH; integer inputs are wei.
  // Normalize both to a wei amount so the unit thresholds below apply
  // consistently and equal costs render identically regardless of shape.
  const weiValue = rawCost.includes('.') ? ethStringToWei(rawCost) : BigInt(rawCost);
  const weiString = weiValue.toString();

  const gweiThreshold = BigInt(1_000_000_000);
  // Prefer ETH once the cost reaches a meaningful fraction of an ether
  // (1e14 wei = 0.0001 ETH). Below that, tens of millions of Gwei read poorly.
  const ethDisplayThreshold = BigInt(100_000_000_000_000);

  if (weiValue >= ethDisplayThreshold) {
    return `${formatDecimalString(formatDecimalUnits(weiString, 18), 6)} ETH`;
  }

  if (weiValue >= gweiThreshold) {
    return `${formatDecimalString(formatDecimalUnits(weiString, 9), 4)} Gwei`;
  }

  return `${weiString} Wei`;
}

function ethStringToWei(rawEth: string): bigint {
  const [wholePart, fractionalPart = ''] = rawEth.split('.');
  // Sub-wei precision is not representable, so truncate beyond 18 decimals.
  const paddedFractional = fractionalPart.slice(0, 18).padEnd(18, '0');
  return BigInt(wholePart) * BigInt('1000000000000000000') + BigInt(paddedFractional);
}

export function formatBlobSize(bytes?: number): string {
  if (bytes === undefined || bytes === null || bytes <= 0) return '-';

  if (bytes >= BYTES_PER_MIB) {
    return `${formatCompactDecimal(bytes / BYTES_PER_MIB, 1)} MB`;
  }

  if (bytes >= BYTES_PER_KIB) {
    return `${formatCompactDecimal(bytes / BYTES_PER_KIB, 1)} KB`;
  }

  return `${formatNumber(bytes)} B`;
}

export function getBlobCount(blobGasUsed?: number, blobSizeBytes?: number): number {
  if (blobGasUsed && blobGasUsed > 0) {
    return Math.max(1, Math.ceil(blobGasUsed / BLOB_GAS_PER_BLOB));
  }

  if (blobSizeBytes && blobSizeBytes > 0) {
    return Math.max(1, Math.ceil(blobSizeBytes / BYTES_PER_BLOB));
  }

  return 1;
}

export function formatBlobCount(count: number): string {
  return `${formatNumber(count)} blob${count === 1 ? '' : 's'}`;
}

export function formatUtilizationPercent(value?: string | number): string {
  if (value === undefined || value === null || value === '') return '-';

  const percent = Number(value);
  if (!Number.isFinite(percent)) return '-';

  return `${formatCompactDecimal(percent, percent < 10 ? 2 : 1)}%`;
}

export function formatFeeHeadroom(value?: string | number): string {
  if (value === undefined || value === null || value === '') return '-';

  return formatUtilizationPercent(value);
}

export function formatBlobFee(gweiValue?: string, weiValue?: string): string {
  if (gweiValue) return safeFormat(() => formatGwei(gweiValue));
  if (weiValue) return safeFormat(() => formatWeiToGwei(weiValue));
  return '-';
}

export function formatBlobWeiCost(weiValue?: string): string {
  if (!weiValue) return '-';
  // Per-blob costs are often a tiny fraction of an ether. Denominate in
  // Gwei/Wei so small values stay precise instead of collapsing to a
  // "<0.000001 ETH" placeholder. These fields are integer wei, so drop any
  // fractional part (wei is indivisible): that keeps the value interpreted
  // as wei rather than being misread as ETH by formatCostEthOrWei's decimal
  // branch, which would overstate the cost by 1e18.
  const integerWei = weiValue.split('.')[0];
  return safeFormat(() => formatCostEthOrWei(integerWei));
}

/**
 * A cost field as a wei amount, so costs from different rows can be added.
 * Follows the indexer's convention that a decimal string is denominated in
 * ETH and an integer string in wei. Returns null for a missing or malformed
 * value, which lets callers tell a genuine zero from an unusable field
 * instead of silently dropping it from a total.
 */
export function costToWei(costEthOrWei?: string | number): bigint | null {
  if (costEthOrWei === undefined || costEthOrWei === null || costEthOrWei === '') return null;

  try {
    const rawCost = normalizeDecimalString(costEthOrWei);
    return rawCost.includes('.') ? ethStringToWei(rawCost) : BigInt(rawCost);
  } catch {
    return null;
  }
}

export function formatBlobTotalCost(totalCost?: string): string {
  if (!totalCost) return '-';
  if (totalCost.includes('.')) return safeFormat(() => formatCostEthOrWei(totalCost));
  return formatBlobWeiCost(totalCost);
}

function safeFormat(formatter: () => string): string {
  try {
    return formatter();
  } catch {
    return '-';
  }
}

/**
 * Numbers stringify to exponent form outside roughly 1e-7 to 1e21, which the
 * decimal parser below rejects. Runaway blob base fees reach that range on a
 * congested testnet, so a numeric caller would throw on exactly the values
 * the scientific-notation formatters exist to handle. "fullwide" keeps plain
 * notation, leaving non-finite and negative values to fail as before.
 */
function decimalNotation(value: number): string {
  if (!Number.isFinite(value)) return String(value);
  return value.toLocaleString('fullwide', {
    useGrouping: false,
    maximumFractionDigits: 20,
  });
}

function normalizeDecimalString(value: string | number): string {
  const rawValue = typeof value === 'string' ? value.trim() : decimalNotation(value);

  if (!/^\d+(?:\.\d+)?$/.test(rawValue)) {
    throw new Error(`Invalid decimal value: ${rawValue}`);
  }

  const [wholePart, fractionalPart] = rawValue.split('.');
  const normalizedWhole = wholePart.replace(/^0+(?=\d)/, '');
  const normalizedFractional = fractionalPart?.replace(/0+$/, '');

  if (!normalizedFractional) {
    return normalizedWhole;
  }

  return `${normalizedWhole}.${normalizedFractional}`;
}

function formatDecimalUnits(value: string, decimals: number): string {
  const [wholePart, fractionalPart = ''] = value.split('.');
  const digits = `${wholePart}${fractionalPart}`;
  const decimalIndex = wholePart.length - decimals;

  if (decimalIndex > 0) {
    return trimTrailingZeros(`${digits.slice(0, decimalIndex)}.${digits.slice(decimalIndex)}`);
  }

  return trimTrailingZeros(`0.${'0'.repeat(Math.abs(decimalIndex))}${digits}`);
}

function trimTrailingZeros(value: string): string {
  const trimmedValue = value.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
  return trimmedValue || '0';
}

function formatDecimalString(value: string, maximumFractionDigits: number): string {
  const normalizedValue = normalizeDecimalString(value);
  const [wholePart, fractionalPart = ''] = normalizedValue.split('.');
  const fractionDigits = Math.max(0, Math.floor(maximumFractionDigits));

  if (fractionDigits === 0) {
    return groupIntegerPart(
      shouldRoundUp(fractionalPart.charAt(0))
        ? incrementIntegerString(wholePart)
        : wholePart
    );
  }

  let roundedWholePart = wholePart;
  let roundedFractionalPart = fractionalPart.slice(0, fractionDigits);
  const nextDigit = fractionalPart.charAt(fractionDigits);

  if (shouldRoundUp(nextDigit)) {
    const rounded = incrementFractionString(
      roundedWholePart,
      roundedFractionalPart.padEnd(fractionDigits, '0')
    );
    roundedWholePart = rounded.wholePart;
    roundedFractionalPart = rounded.fractionalPart;
  }

  const trimmedFractionalPart = roundedFractionalPart.replace(/0+$/, '');
  const formattedWholePart = groupIntegerPart(roundedWholePart);

  if (!trimmedFractionalPart) {
    return formattedWholePart;
  }

  return `${formattedWholePart}.${trimmedFractionalPart}`;
}

function formatCompactDecimal(value: number, maximumFractionDigits: number): string {
  return new Intl.NumberFormat('en-US', {
    maximumFractionDigits,
  }).format(value);
}

function incrementFractionString(wholePart: string, fractionalPart: string) {
  const digits = fractionalPart.split('');

  for (let index = digits.length - 1; index >= 0; index -= 1) {
    const nextDigit = Number(digits[index]) + 1;
    if (nextDigit < 10) {
      digits[index] = nextDigit.toString();
      return {
        wholePart,
        fractionalPart: digits.join(''),
      };
    }

    digits[index] = '0';
  }

  return {
    wholePart: incrementIntegerString(wholePart),
    fractionalPart: digits.join(''),
  };
}

function incrementIntegerString(value: string): string {
  return (BigInt(value) + BigInt(1)).toString();
}

function groupIntegerPart(value: string): string {
  return value.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function shouldRoundUp(value: string): boolean {
  return value >= '5' && value <= '9';
}

const SEARCH_PREFIXES = ['block', 'tx', 'blob', 'rollup'] as const;
type SearchPrefix = (typeof SEARCH_PREFIXES)[number];

const BLOCK_NUMBER_PATTERN = /^\d+$/;
const ADDRESS_PATTERN = /^0x[0-9a-f]{40}$/i;
const HASH_64_PATTERN = /^0x[0-9a-f]{64}$/i;

/**
 * Parse a search query into a navigable target. Accepts a bare block number,
 * address, transaction hash, or blob versioned hash, optionally qualified
 * with one of the `block:` / `tx:` / `blob:` / `rollup:` prefixes offered in
 * the search modal. A bare 64-hex hash starting `0x01` is treated as a blob
 * versioned hash (their version byte is always 0x01), any other as a
 * transaction hash. Returns null when the query doesn't resolve to a
 * destination.
 */
export function parseSearchQuery(query: string): SearchTarget | null {
  let value = query.trim();
  let prefix: SearchPrefix | null = null;

  const prefixMatch = value.match(/^([a-z]+):\s*(.*)$/i);
  if (prefixMatch) {
    const candidate = prefixMatch[1].toLowerCase();
    if (!(SEARCH_PREFIXES as readonly string[]).includes(candidate)) return null;
    prefix = candidate as SearchPrefix;
    value = prefixMatch[2].trim();
  }
  if (!value) return null;

  const blockNumber = value.replace(/,/g, '');
  if ((prefix === null || prefix === 'block') && BLOCK_NUMBER_PATTERN.test(blockNumber)) {
    return Number(blockNumber) > 0 ? { kind: 'block', blockNumber } : null;
  }
  if ((prefix === null || prefix === 'rollup') && ADDRESS_PATTERN.test(value)) {
    return { kind: 'address', address: value.toLowerCase() };
  }
  if (HASH_64_PATTERN.test(value)) {
    const hash = value.toLowerCase();
    const isVersionedBlobHash = hash.startsWith('0x01');
    if (prefix === 'blob') {
      return isVersionedBlobHash ? { kind: 'blob', versionedHash: hash } : null;
    }
    if (prefix === 'tx') {
      return { kind: 'transaction', txHash: hash };
    }
    if (prefix === null) {
      return isVersionedBlobHash
        ? { kind: 'blob', versionedHash: hash }
        : { kind: 'transaction', txHash: hash };
    }
  }
  return null;
}

/**
 * Beacon chain genesis timestamps in seconds, keyed by the indexer's
 * network_name values. Used to derive beacon slots from execution block
 * timestamps: post-merge, every block timestamp sits exactly on a slot
 * boundary, so slot = (timestamp - genesis) / SECONDS_PER_BLOCK.
 *
 * Stopgap until the indexer exposes the authoritative slot on BlobResponse;
 * networks missing from this map simply cannot derive a slot.
 */
const BEACON_GENESIS_SECONDS: Record<string, number> = {
  mainnet: 1606824023,
  sepolia: 1655733600,
};

/**
 * Derive the beacon slot containing a block from its timestamp. Returns null
 * when the network has no known beacon genesis, the timestamp is unparseable,
 * or the timestamp predates genesis.
 */
export function deriveBeaconSlot(timestamp: string, networkName: string): number | null {
  const genesis = BEACON_GENESIS_SECONDS[networkName?.toLowerCase()];
  if (genesis === undefined) return null;

  const ms = Date.parse(timestamp);
  if (Number.isNaN(ms)) return null;

  const seconds = Math.floor(ms / 1000);
  if (seconds < genesis) return null;

  return Math.floor((seconds - genesis) / SECONDS_PER_BLOCK);
}

/**
 * Beacon slot for a blob row. Prefers the indexer's authoritative slot field;
 * falls back to timestamp derivation for responses from API deployments that
 * predate the field.
 */
export function beaconSlotForBlob(
  blob: Pick<BlobResponse, 'slot' | 'timestamp' | 'network_name'>
): number | null {
  if (typeof blob.slot === 'number' && Number.isInteger(blob.slot) && blob.slot >= 0) {
    return blob.slot;
  }
  return deriveBeaconSlot(blob.timestamp, blob.network_name);
}

// ---- Relatable derived stats ----
// Pure conversions that translate raw blob metrics (blob counts, wei costs,
// window durations) into everyday units for the dashboard's "Blob Math"
// strip. Cost math stays in BigInt wei so totals beyond Number precision
// divide exactly.

/**
 * Total cost fields arrive in two shapes: `total_cost_wei` is an integer wei
 * string (defensively truncate any fractional part, wei is indivisible), and
 * `total_cost_eth` follows chartAggregation's weiToEth heuristic: a decimal
 * point means an ETH amount, a bare integer means wei from an older backend.
 * Returns null when neither field parses.
 */
function parseWindowCostToWei(totalCostWei?: string, totalCostEth?: string): bigint | null {
  const weiField = totalCostWei?.trim();
  if (weiField) {
    const wholeWei = weiField.split('.')[0];
    return /^\d+$/.test(wholeWei) ? BigInt(wholeWei) : null;
  }

  const ethField = totalCostEth?.trim();
  if (!ethField) return null;

  if (ethField.includes('.')) {
    return /^\d+\.\d+$/.test(ethField) ? ethStringToWei(ethField) : null;
  }

  return /^\d+$/.test(ethField) ? BigInt(ethField) : null;
}

/**
 * Average cost of posting one MiB of blob data over a stats window, in wei.
 * Each blob carries 128 KiB, so the denominator is the window's full blob
 * payload. Returns null when the window has no blobs or no parseable cost.
 */
export function computeCostPerMibWei(
  totalBlobs: number,
  totalCostWei?: string,
  totalCostEth?: string
): bigint | null {
  if (!Number.isInteger(totalBlobs) || totalBlobs <= 0) return null;

  const costWei = parseWindowCostToWei(totalCostWei, totalCostEth);
  if (costWei === null) return null;

  return (costWei * BigInt(BYTES_PER_MIB)) / (BigInt(totalBlobs) * BigInt(BYTES_PER_BLOB));
}

/**
 * Average spacing between blobs across a window. Returns null when the
 * window has no blobs or no positive duration, so callers can distinguish
 * "no cadence" from a genuinely tiny interval.
 */
export function computeSecondsPerBlob(
  totalBlobs: number,
  durationSeconds: number
): number | null {
  if (!Number.isFinite(totalBlobs) || totalBlobs <= 0) return null;
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) return null;

  return durationSeconds / totalBlobs;
}

/**
 * Render a blob interval like "12.5s" or "2 min". Sub-tenth intervals clamp
 * to "<0.1s" instead of rounding to a nonsensical "0s".
 */
export function formatBlobCadence(secondsPerBlob: number | null): string {
  if (secondsPerBlob === null || !Number.isFinite(secondsPerBlob) || secondsPerBlob <= 0) {
    return '-';
  }

  if (secondsPerBlob < 0.1) return '<0.1s';
  if (secondsPerBlob < 60) return `${formatCompactDecimal(secondsPerBlob, 1)}s`;

  return formatDuration(secondsPerBlob);
}

/** Bytes carried by a blob count (128 KiB per blob). Malformed counts map to 0. */
export function blobCountToBytes(blobCount: number): number {
  if (!Number.isFinite(blobCount) || blobCount <= 0) return 0;

  return blobCount * BYTES_PER_BLOB;
}

/**
 * Data volume with GB/TB tiers on top of formatBlobSize's B/KB/MB. Like
 * formatBlobSize, uses binary multiples with the everyday decimal labels.
 */
export function formatDataVolume(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '-';

  if (bytes >= BYTES_PER_TIB) {
    return `${formatCompactDecimal(bytes / BYTES_PER_TIB, 2)} TB`;
  }

  if (bytes >= BYTES_PER_GIB) {
    return `${formatCompactDecimal(bytes / BYTES_PER_GIB, 2)} GB`;
  }

  return formatBlobSize(bytes);
}

/**
 * Sustained data rate implied by a window's blob count, in bytes per
 * second. Returns null without blobs or a positive duration.
 */
export function computeBlobBytesPerSecond(
  totalBlobs: number,
  durationSeconds: number
): number | null {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) return null;

  const bytes = blobCountToBytes(totalBlobs);
  if (bytes <= 0) return null;

  return bytes / durationSeconds;
}

/** Render a byte rate like "57.1 KB/s" or "1.2 MB/s". */
export function formatDataRate(bytesPerSecond: number | null): string {
  if (bytesPerSecond === null || !Number.isFinite(bytesPerSecond) || bytesPerSecond <= 0) {
    return '-';
  }

  return `${formatDataVolume(bytesPerSecond)}/s`;
}

/**
 * Comparisons small enough that the count reads as a quantity rather than
 * noise. Above this, "4.7B emoji" says less about scale than a comparison
 * whose count is in the thousands, so the larger-count entries are only
 * used when nothing in this band fits.
 */
const RELATABLE_COMPARISON_CEILING = 1_000_000;

/**
 * One of DATA_COMPARISONS rendered against a byte volume, e.g. "138 floppy
 * disks" or "1.4K copies of the Bible". The seed picks which comparison,
 * so callers can rotate through the pool (by passing a refresh timestamp,
 * say) while keeping this function pure. Comparisons bigger than the
 * volume itself are skipped, so the count is always at least one.
 *
 * Returns null when the volume is invalid or smaller than every comparison
 * in the pool, letting callers fall back to a plainer caption.
 */
export function formatDataComparison(bytes: number, seed: number): string | null {
  if (!Number.isFinite(bytes) || bytes <= 0) return null;

  // The comparison must fit inside the volume at least once. Rounding here
  // instead would admit entries half again the size of the volume and
  // render them as "0.5 DVDs".
  const eligible = DATA_COMPARISONS.filter(
    (comparison) => comparison.bytes > 0 && bytes / comparison.bytes >= 1
  );
  if (eligible.length === 0) return null;

  const relatable = eligible.filter(
    (comparison) => bytes / comparison.bytes <= RELATABLE_COMPARISON_CEILING
  );
  const pool = relatable.length > 0 ? relatable : eligible;

  const normalizedSeed = Number.isFinite(seed) ? Math.abs(Math.trunc(seed)) : 0;
  const comparison = pool[normalizedSeed % pool.length];

  const count = bytes / comparison.bytes;
  const formatted = new Intl.NumberFormat('en-US', {
    notation: 'compact',
    // Below ten, a bare integer loses too much ("1 DVD" for 1.9 DVDs), so
    // keep a decimal place there and round to whole units above it.
    maximumFractionDigits: count < 10 ? 1 : 0,
  }).format(count);

  // Only an exact one takes the singular: English pluralizes "1.1 tweets".
  return `${formatted} ${formatted === '1' ? comparison.singular : comparison.plural}`;
}

/**
 * ETH rendering for wei values that may be negative, like the cost
 * comparison's savings_wei when calldata would somehow have been cheaper.
 * Fractional wei is truncated. Returns null when the value is missing or
 * unparseable; "-0" collapses to "0 ETH".
 */
export function formatSignedWeiToEth(weiValue?: string): string | null {
  if (weiValue === undefined) return null;

  const trimmed = weiValue.trim();
  const negative = trimmed.startsWith('-');
  const magnitude = (negative ? trimmed.slice(1) : trimmed).split('.')[0];
  if (!/^\d+$/.test(magnitude)) return null;

  if (BigInt(magnitude) === BigInt(0)) return '0 ETH';

  const formatted = formatWeiToEth(magnitude, true);
  return negative ? `-${formatted}` : formatted;
}

/**
 * Attribution categories that bucket unidentified senders rather than naming
 * a real poster; a "top rollup" readout must never crown them.
 */
const NEUTRAL_USAGE_CATEGORIES = new Set(['other', 'unknown']);

/**
 * The named entity posting the most blobs in an attribution summary, or null
 * when every share is a neutral bucket or empty. Selecting the max locally
 * keeps the result correct even if the backend's ordering contract changes.
 */
export function selectTopUsageShare(
  shares: ReadonlyArray<BackendAttributionUsageShare>
): BackendAttributionUsageShare | null {
  return shares.reduce<BackendAttributionUsageShare | null>((top, share) => {
    if (NEUTRAL_USAGE_CATEGORIES.has((share.category ?? '').toLowerCase())) return top;
    if (!Number.isFinite(share.blob_count) || share.blob_count <= 0) return top;

    return !top || share.blob_count > top.blob_count ? share : top;
  }, null);
}

/**
 * Seconds covered by a chart response's start/end timestamps. Returns null
 * when either timestamp is unparseable or the interval is not positive.
 */
export function durationSecondsBetween(startTime: string, endTime: string): number | null {
  const start = Date.parse(startTime);
  const end = Date.parse(endTime);
  if (Number.isNaN(start) || Number.isNaN(end) || end <= start) return null;

  return (end - start) / 1000;
}
