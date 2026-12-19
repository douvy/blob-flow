"use client";

import React from 'react';

export default function ExplainerSection({ className = '' }: { className?: string }) {
  return (
    <section className={`bg-[#14161a] rounded-lg p-6 border border-divider ${className}`}>
      
      <div className="prose prose-invert max-w-none">
        <p className="text-[#b8bdc7]">
        Blobs (Binary Large Objects) are data structures introduced in Ethereum&apos;s EIP-4844 (&quot;Proto-Danksharding&quot;) that provide cost-efficient storage for Layer 2 rollups, reducing fees compared to traditional calldata. These temporary structures attach to blocks without affecting Ethereum&apos;s state.
        </p>
        
        <p className="text-[#b8bdc7] mt-4">
        Key benefits:
        </p>
        
        <ul className="list-disc pl-5 mt-2 text-[#b8bdc7]">
          <li>Lower transaction costs for rollup users</li>
          <li>Increased data throughput for Layer 2 solutions</li>
          <li>Progress toward Ethereum&apos;s full sharding</li>
          <li>Data availability without permanent state bloat</li>
        </ul>
        
        <p className="text-[#b8bdc7] mt-4">
        BlobFlow tracks blob usage, costs, and attribution across rollup providers in real time: fees, blocks, and mempool activity update live as each new block lands.
        </p>
        
        <div className="mt-6">
          <a 
            href="https://eips.ethereum.org/EIPS/eip-4844" 
            target="_blank" 
            rel="noopener noreferrer"
            className="text-lightBlue hover:text-lightBlue/80 inline-flex items-center"
          >
            Read EIP-4844 Specification
            <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 ml-2" viewBox="0 0 20 20" fill="currentColor">
              <path fillRule="evenodd" d="M10.293 5.293a1 1 0 011.414 0l4 4a1 1 0 010 1.414l-4 4a1 1 0 01-1.414-1.414L12.586 11H5a1 1 0 110-2h7.586l-2.293-2.293a1 1 0 010-1.414z" clipRule="evenodd" />
            </svg>
          </a>
        </div>
      </div>
    </section>
  );
}
