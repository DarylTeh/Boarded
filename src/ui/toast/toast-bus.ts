import type { ToastEvent, Unsubscribe } from '../../shared/contracts';
import { createEmitter } from '../../shared/events/emitter';

export type Toast = Extract<ToastEvent, { action: 'show' }>;

export interface ToastBus {
  publish(event: ToastEvent): void;
  /** User dismissal: later progress updates for the same task stay hidden. */
  dismiss(taskId: string): void;
  getSnapshot(): readonly Toast[];
  subscribe(listener: () => void): Unsubscribe;
}

export function createToastBus(): ToastBus {
  let toasts: readonly Toast[] = [];
  const muted = new Set<string>();
  const emitter = createEmitter<undefined>();
  const set = (next: readonly Toast[]) => {
    toasts = next;
    emitter.emit(undefined);
  };
  const remove = (taskId: string) => set(toasts.filter((t) => t.taskId !== taskId));

  return {
    publish(event) {
      if (event.action === 'dismiss') {
        muted.delete(event.taskId);
        remove(event.taskId);
        return;
      }
      if (event.kind === 'progress' && muted.has(event.taskId)) return;
      muted.delete(event.taskId);
      const toast: Toast = {
        ...event,
        title: event.title.slice(0, 80),
        message: event.message?.slice(0, 200) ?? null,
      };
      const exists = toasts.some((t) => t.taskId === toast.taskId);
      set(exists ? toasts.map((t) => (t.taskId === toast.taskId ? toast : t)) : [...toasts, toast]);
    },
    dismiss(taskId) {
      muted.add(taskId);
      remove(taskId);
    },
    getSnapshot: () => toasts,
    subscribe: (listener) => emitter.subscribe(listener),
  };
}

export const showToast = (
  bus: ToastBus,
  taskId: string,
  kind: Toast['kind'],
  title: string,
  message: string | null = null,
  progress: number | null = null,
) => bus.publish({ action: 'show', taskId, kind, title, message, progress, dismissible: true });
