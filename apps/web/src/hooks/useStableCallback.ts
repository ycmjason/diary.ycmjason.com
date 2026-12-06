import { useCallback } from 'react';
import { useLatestRef } from './useLatestRef';

export const useStableCallback = <const Args extends readonly unknown[], Result>(
  cb: (...args: Args) => Result,
): ((...args: Args) => Result) => {
  const cbRef = useLatestRef(cb);
  return useCallback((...args: Args) => cbRef.current(...args), []);
};
