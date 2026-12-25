import {
  elementScroll,
  observeElementOffset,
  observeElementRect,
  Virtualizer,
  type VirtualizerOptions,
} from '@tanstack/react-virtual';
import { useLayoutEffect, useReducer, useState, type RefObject } from 'react';

interface Options {
  count: number;
  scroller: RefObject<HTMLDivElement | null>;
  estimateSize: (index: number) => number;
  getKey: (index: number) => string | number;
}

/**
 * TanStack Virtual adapter that hands components plain values. The stock hook returns one mutable
 * object with getters, which React cannot memoize safely (react-hooks/incompatible-library).
 */
export function useListVirtualizer({ count, scroller, estimateSize, getKey }: Options) {
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const options: VirtualizerOptions<HTMLDivElement, Element> = {
    count,
    estimateSize,
    getItemKey: getKey,
    overscan: 6,
    getScrollElement: () => scroller.current,
    observeElementRect,
    observeElementOffset,
    scrollToFn: elementScroll,
    onChange: () => rerender(),
  };
  const [virtualizer] = useState(() => new Virtualizer(options));
  virtualizer.setOptions(options);
  useLayoutEffect(() => virtualizer._didMount(), [virtualizer]);
  useLayoutEffect(() => virtualizer._willUpdate());
  return {
    rows: virtualizer.getVirtualItems(),
    totalSize: virtualizer.getTotalSize(),
    measure: virtualizer.measureElement,
  };
}
