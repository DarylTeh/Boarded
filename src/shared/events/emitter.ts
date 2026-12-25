import type { Unsubscribe } from '../contracts';

export function createEmitter<T>() {
  const listeners = new Set<(event: T) => void>();
  return {
    emit(event: T): void {
      for (const listener of [...listeners]) listener(event);
    },
    subscribe(listener: (event: T) => void): Unsubscribe {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
