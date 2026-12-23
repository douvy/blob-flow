"use client";

import React from 'react';
import { DEFAULT_NETWORK } from '@/constants';
import { useNetwork } from '@/hooks/useNetwork';

/** Tells visitors browsing another network that the archive does not cover it. */
export default function ArchiveNetworkNotice() {
  const { selectedNetwork } = useNetwork();
  if (selectedNetwork.apiParam === DEFAULT_NETWORK.apiParam) return null;

  return (
    <p
      role="note"
      className="mb-6 rounded-lg border border-yellow-400/40 bg-yellow-400/10 p-4 text-sm leading-6 text-white"
    >
      {selectedNetwork.name} blobs are not archived. Everything on this page is for Ethereum
      mainnet.
    </p>
  );
}
