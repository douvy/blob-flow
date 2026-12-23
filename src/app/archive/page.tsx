import type { Metadata } from 'next';
import ArchiveCompleteness from '@/components/ArchiveCompleteness';
import ArchiveGrowthChart from '@/components/ArchiveGrowthChart';
import ArchiveHealth from '@/components/ArchiveHealth';
import ArchiveNetworkNotice from '@/components/ArchiveNetworkNotice';
import ArchiveStats from '@/components/ArchiveStats';
import ArchiveUsage from '@/components/ArchiveUsage';
import CodeBlock from '@/components/CodeBlock';
import CopyButton from '@/components/CopyButton';
import {
  API_BASE_URL,
  BLOAR_REPO_URL,
  BLOB_ARCHIVE_BEACON_URL,
  BLOB_ARCHIVE_SITE_URL,
  SITE_URL,
} from '@/constants';
import {
  BEACON_REQUEST,
  blockBlobsScript,
  NITRO_FALLBACK_FLAGS,
  NITRO_ONLY_FLAGS,
  singleBlobScript,
} from '@/lib/archive';
import { archiveMetadata } from '@/lib/pageMetadata';

export const metadata: Metadata = archiveMetadata();

const ENDPOINTS = [
  { path: '/eth/v1/beacon/genesis', use: 'Genesis time. Nitro reads it at startup.' },
  { path: '/eth/v1/config/spec', use: 'Seconds per slot. Nitro reads it at startup.' },
  {
    path: '/eth/v1/beacon/blobs/{slot}',
    use: 'Blobs in a slot, as hex in JSON. Repeat versioned_hashes to pick specific blobs.',
  },
];

const RESPONSES = [
  { status: '404', meaning: 'The slot does not contain that hash, or it is from before Dencun.' },
  { status: '429', meaning: 'Too many connections are open. Wait, then retry.' },
  { status: '503', meaning: 'The slot is not archived yet. Wait for Retry-After, then retry.' },
];

const linkClass = 'text-lightBlue underline underline-offset-2 hover:text-white';
const headingClass = 'mb-2 text-2xl font-windsor-bold text-white';
const proseClass = 'text-sm leading-6 text-[#b8bdc7]';

function DefinitionTable({
  headers,
  rows,
}: {
  headers: [string, string];
  rows: [string, string][];
}) {
  return (
    <div className="overflow-x-auto rounded-lg border border-divider">
      <table className="w-full text-left text-sm">
        <thead className="bg-[#16171b] text-[#b8bdc7]">
          <tr>
            {headers.map((header) => (
              <th key={header} scope="col" className="px-4 py-2 font-medium">
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([term, detail]) => (
            <tr key={term} className="border-t border-divider">
              <td className="px-4 py-2.5 align-top">
                <code className="whitespace-nowrap text-white">{term}</code>
              </td>
              <td className="px-4 py-2.5 text-[#b8bdc7]">{detail}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function ArchivePage() {
  return (
    <div className="container mx-auto max-w-5xl px-4 py-8">
      <header className="mb-6">
        <div className="mb-2 flex flex-wrap items-center gap-3">
          <h1 className="text-3xl font-windsor-bold text-white">Blob Archive</h1>
          <span className="rounded-full border border-dividerBlue bg-darkBlue px-3 py-1 text-xs text-white">
            Ethereum mainnet only
          </span>
        </div>
        <p className="max-w-3xl text-sm leading-6 text-bodyText">
          Beacon nodes delete blobs after about 18 days. We keep every Ethereum mainnet blob
          since Dencun and serve them over the standard beacon API, so an Arbitrum node can sync
          from us. It is free and needs no API key.
        </p>
      </header>

      <ArchiveNetworkNotice />

      <ArchiveStats />
      <p className={`${proseClass} mt-3 max-w-3xl`}>
        &ldquo;Recent blobs&rdquo; checks one blob from about ten minutes ago. The onchain totals
        come from our indexer, not the archive.
      </p>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dividerBlue bg-darkBlue p-4">
        <div className="min-w-0">
          <div className="mb-1 text-sm text-[#b8bdc7]">Beacon URL</div>
          <code className="break-all text-lg text-white">{BLOB_ARCHIVE_BEACON_URL}</code>
        </div>
        <CopyButton value={BLOB_ARCHIVE_BEACON_URL} label="beacon URL" />
      </div>

      <section className="mt-12" aria-labelledby="nitro">
        <h2 id="nitro" className={headingClass}>
          Sync an Arbitrum Nitro node
        </h2>
        <p className={`${proseClass} mb-4 max-w-3xl`}>
          Add these flags to your node command. You need Nitro v3.7.5 or newer and your own
          Ethereum mainnet execution RPC. This works for Arbitrum One and any other
          Nitro chain that posts its blobs to Ethereum mainnet.
        </p>
        <div className="space-y-4">
          <CodeBlock title="If you run a beacon node (recommended)" code={NITRO_FALLBACK_FLAGS} />
          <p className={`${proseClass} max-w-3xl`}>
            Nitro asks your beacon node first and only comes to us when that request fails,
            such as when the blob has expired there.
          </p>
          <CodeBlock title="If you have no beacon node" code={NITRO_ONLY_FLAGS} />
          <p className={`${proseClass} max-w-3xl`}>
            New blobs usually reach the archive a few minutes after they land onchain, so a fully
            synced node will trail by about that much when reading batches from Ethereum.
          </p>
        </div>
        <p className={`${proseClass} mt-4 max-w-3xl`}>
          You do not have to trust our data. By default, Nitro recomputes each blob&apos;s
          commitment and rejects any blob that does not match the hash recorded onchain.
        </p>
      </section>

      <section className="mt-12" aria-labelledby="completeness">
        <h2 id="completeness" className={headingClass}>
          Completeness
        </h2>
        <p className={`${proseClass} mb-4 max-w-3xl`}>
          We look up every mainnet blob from our index in the archive&apos;s own index, oldest
          first. This finds blobs the archive never recorded. It does not download each blob.
        </p>
        <ArchiveCompleteness />
      </section>

      <section className="mt-12" aria-labelledby="growth">
        <h2 id="growth" className={headingClass}>
          Archive growth
        </h2>
        <p className={`${proseClass} mb-4 max-w-3xl`}>
          Raw blob data since Dencun, by the L2 or app that posted it.
        </p>
        <ArchiveGrowthChart />
      </section>

      <section className="mt-12" aria-labelledby="health">
        <h2 id="health" className={headingClass}>
          Server uptime and sync
        </h2>
        <p className={`${proseClass} mb-4 max-w-3xl`}>
          Once a minute, we check that the archive server is ready to answer requests. Days are
          in UTC.
        </p>
        <ArchiveHealth />
      </section>

      <ArchiveUsage>
        <h2 id="usage" className={`${headingClass} mt-12`}>
          Service usage
        </h2>
        <p className={`${proseClass} mb-4 max-w-3xl`}>
          Blob requests to the beacon URL over the last 7 days, estimated by Cloudflare.
        </p>
      </ArchiveUsage>

      <section className="mt-12" aria-labelledby="endpoints">
        <h2 id="endpoints" className={headingClass}>
          Beacon endpoints
        </h2>
        <p className={`${proseClass} mb-4 max-w-3xl`}>
          Only the three routes Nitro needs are served. The older <code>blob_sidecars</code>{' '}
          route is not.
        </p>
        <DefinitionTable
          headers={['Path', 'Returns']}
          rows={ENDPOINTS.map(({ path, use }) => [path, use])}
        />
        <div className="mt-4">
          <CodeBlock title="Fetch an Arbitrum One blob from July 2026" code={BEACON_REQUEST} />
        </div>
      </section>

      <section className="mt-12" aria-labelledby="download">
        <h2 id="download" className={headingClass}>
          Download raw blobs
        </h2>
        <p className={`${proseClass} mb-4 max-w-3xl`}>
          For your own scripts, this endpoint returns one blob as binary instead of hex. The
          examples need <code>curl</code> and <code>jq</code>. To download a single blob by hand,
          search for its transaction and use the Download button there.
        </p>
        <div className="space-y-4">
          <CodeBlock title="One blob, by versioned hash" code={singleBlobScript(SITE_URL, API_BASE_URL)} />
          <CodeBlock title="Every blob in a block" code={blockBlobsScript(SITE_URL, API_BASE_URL)} />
        </div>
        <p className={`${proseClass} mt-4 max-w-3xl`}>
          Our index has no versioned hash for some of the earliest blobs, from March 2024. Those
          are still archived: request their slot from the beacon endpoint above.
        </p>
      </section>

      <section className="mt-12" aria-labelledby="limits">
        <h2 id="limits" className={headingClass}>
          Errors and limits
        </h2>
        <p className={`${proseClass} mb-4 max-w-3xl`}>
          This is a best-effort public service with shared bandwidth and no uptime guarantee.
          Keep parallel downloads modest.
        </p>
        <DefinitionTable
          headers={['Status', 'Meaning']}
          rows={RESPONSES.map(({ status, meaning }) => [status, meaning])}
        />
        <p className={`${proseClass} mt-4 max-w-3xl`}>
          For heavy or production use, run your own copy. The archive is a{' '}
          <a href={BLOAR_REPO_URL} target="_blank" rel="noopener noreferrer" className={linkClass}>
            bloar
          </a>{' '}
          follower of the open{' '}
          <a href={BLOB_ARCHIVE_SITE_URL} target="_blank" rel="noopener noreferrer" className={linkClass}>
            BlobArchive
          </a>{' '}
          network, and anyone can run one.
        </p>
      </section>
    </div>
  );
}
