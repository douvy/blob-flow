import React from 'react';
import CopyButton from './CopyButton';

/** A copyable snippet with a caption. Long lines scroll inside the block. */
export default function CodeBlock({ title, code }: { title: string; code: string }) {
  return (
    <figure className="overflow-hidden rounded-lg border border-divider bg-[#101114]">
      <figcaption className="flex items-center justify-between gap-3 border-b border-divider bg-[#16171b] px-4 py-2 text-sm text-[#b8bdc7]">
        {title}
        <CopyButton value={code} label={title} />
      </figcaption>
      <pre
        tabIndex={0}
        aria-label={title}
        className="overflow-x-auto p-4 text-[13px] leading-6 text-[#dfe3ea] focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#3B55E6]"
      >
        <code>{code}</code>
      </pre>
    </figure>
  );
}
