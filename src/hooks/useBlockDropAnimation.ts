"use client";

import React from 'react';
import { arrivedColumnKeys } from '@/lib/blobStream';

/** How long one transaction takes to fall into place, in ms. */
const DROP_MS = 620;

/** Delay between successive transactions in a block, bottom first, in ms. */
const STAGGER_MS = 70;

/** How long the stream takes to slide left once the new block has landed, in ms. */
const SLIDE_MS = 420;

/**
 * Falls with gravity (ease-in), lands, rebounds a few pixels and settles.
 * Per-keyframe easing applies to the segment that starts at that keyframe.
 */
function dropKeyframes(distance: number): Keyframe[] {
  return [
    { transform: `translateY(${-distance}px)`, opacity: 0, easing: 'cubic-bezier(0.55, 0, 1, 0.45)' },
    { opacity: 1, offset: 0.2 },
    { transform: 'translateY(0)', offset: 0.72, easing: 'cubic-bezier(0, 0.55, 0.45, 1)' },
    { transform: 'translateY(-4px)', offset: 0.86, easing: 'cubic-bezier(0.55, 0, 1, 0.45)' },
    { transform: 'translateY(0)', opacity: 1 },
  ];
}

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Animates blocks arriving at the newest end of the blob stream: each new
 * block's transactions drop into the slot being built, bottom first, and once
 * they land the whole stream slides one column left to make room for the next
 * slot.
 *
 * Runs through the Web Animations API from a layout effect rather than CSS
 * classes, so the animation starts before the first paint of the new column
 * (no frame of the block already in place) and survives the re-renders that
 * live data and hover state cause while it plays. `fill: 'backwards'` holds
 * the start state through each delay.
 *
 * Elements are found by data attributes: the grid's columns carry
 * `data-column-key`, transaction stacks `data-tx-stack`, and the count label
 * `data-column-label`.
 */
export function useBlockDropAnimation(
  gridRef: React.RefObject<HTMLElement | null>,
  columnKeys: string[]
): void {
  const previousKeysRef = React.useRef<Set<string> | null>(null);
  const signature = columnKeys.join(',');

  React.useLayoutEffect(() => {
    const keys = signature ? signature.split(',') : [];
    const arrived = arrivedColumnKeys(previousKeysRef.current, keys);
    previousKeysRef.current = new Set(keys);

    const grid = gridRef.current;
    if (!grid || arrived.length === 0 || prefersReducedMotion()) return;
    if (typeof grid.animate !== 'function') return;

    const gridRect = grid.getBoundingClientRect();
    // One extra track for the slot being built, which is always last.
    const columnWidth = gridRect.width / (keys.length + 1);
    let landedAt = 0;

    const columnsByKey = new Map(
      Array.from(grid.querySelectorAll<HTMLElement>('[data-column-key]')).map((element) => [
        element.dataset.columnKey,
        element,
      ])
    );

    arrived.forEach((key, columnIndex) => {
      const column = columnsByKey.get(key);
      if (!column) return;
      const columnDelay = columnIndex * 180;

      // DOM order is bottom first (the column stacks with flex-col-reverse),
      // which is the order blocks fill.
      const stacks = Array.from(column.querySelectorAll<HTMLElement>('[data-tx-stack]'));
      stacks.forEach((stack, stackIndex) => {
        const rect = stack.getBoundingClientRect();
        // Fall from just above the chart, so every batch enters from the top
        // edge however high it ends up.
        const distance = rect.bottom - gridRect.top;
        const delay = columnDelay + stackIndex * STAGGER_MS;
        stack.animate(dropKeyframes(distance), { duration: DROP_MS, delay, fill: 'backwards' });
        landedAt = Math.max(landedAt, delay + DROP_MS * 0.72);
      });

      // The fee segment is an SVG element; Element carries animate for both.
      column
        .querySelectorAll<Element>('[data-column-label], [data-fee-segment]')
        .forEach((element) => {
          if (typeof element.animate !== 'function') return;
          element.animate([{ opacity: 0 }, { opacity: 1 }], {
            duration: 300,
            delay: columnDelay,
            fill: 'backwards',
          });
        });
    });

    // The new blocks land in the slot-being-built position (the grid starts
    // offset right by one column per arrival), then everything slides left.
    grid.animate(
      [{ transform: `translateX(${arrived.length * columnWidth}px)` }, { transform: 'translateX(0)' }],
      {
        duration: SLIDE_MS,
        delay: landedAt + 120,
        easing: 'cubic-bezier(0.25, 0.8, 0.25, 1)',
        fill: 'backwards',
      }
    );
  }, [gridRef, signature]);
}
