import { CircleCheck, CircleX, Info, LoaderCircle, Move, TriangleAlert, X } from 'lucide-react';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { IconButton } from '../components/IconButton';
import type { Toast, ToastBus } from './toast-bus';

const CORNERS = ['top-right', 'bottom-right', 'bottom-left', 'top-left'] as const;
type Corner = (typeof CORNERS)[number];
const POSITION: Record<Corner, string> = {
  'bottom-right': 'bottom-3 right-3',
  'bottom-left': 'bottom-3 left-3',
  // Top corners start below the sticky header, clear of the step controls.
  'top-left': 'top-[7.5rem] left-3 md:top-20',
  'top-right': 'top-[7.5rem] right-3 md:top-20',
};
const ICON = {
  info: <Info size={18} className="text-accent" />,
  progress: <LoaderCircle size={18} className="animate-spin text-accent" />,
  success: <CircleCheck size={18} className="text-green" />,
  warning: <TriangleAlert size={18} className="text-warning" />,
  error: <CircleX size={18} className="text-danger" />,
};
export const AUTO_DISMISS_MS = 6000;
export const MAX_VISIBLE = 2;

function ToastCard({ toast, bus }: { toast: Toast; bus: ToastBus }) {
  useEffect(() => {
    if (toast.kind !== 'success' && toast.kind !== 'info') return;
    const timer = setTimeout(
      () => bus.publish({ action: 'dismiss', taskId: toast.taskId }),
      AUTO_DISMISS_MS,
    );
    return () => clearTimeout(timer);
  }, [bus, toast]);

  const percent = toast.progress === null ? null : Math.round(toast.progress * 100);
  return (
    <li
      data-testid="toast"
      data-task-id={toast.taskId}
      data-kind={toast.kind}
      className="pointer-events-auto flex items-start gap-3 rounded-xl border border-line py-2 pr-1 pl-4 shadow-lg shadow-ink/10"
      style={{ backgroundColor: 'rgba(0, 0, 0, 0.8)' }}
    >
      <span className="mt-3 flex-none" aria-hidden="true">
        {ICON[toast.kind]}
      </span>
      <div className="min-w-0 flex-1 py-2">
        <p className="m-0 text-sm font-semibold">{toast.title}</p>
        {toast.message && <p className="m-0 text-xs text-muted">{toast.message}</p>}
        {percent !== null && (
          <div
            role="progressbar"
            aria-label={toast.title}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
            className="mt-2 h-1.5 overflow-hidden rounded-full bg-ink/20"
          >
            <div className="h-full rounded-full bg-accent" style={{ width: `${percent}%` }} />
          </div>
        )}
      </div>
      {toast.dismissible && (
        <IconButton
          label={`Dismiss notification: ${toast.title}`}
          tip="Dismiss"
          side="left"
          onClick={() => bus.dismiss(toast.taskId)}
        >
          <X size={18} />
        </IconButton>
      )}
    </li>
  );
}

export function ToastHost({ bus }: { bus: ToastBus }) {
  const toasts = useSyncExternalStore(bus.subscribe, bus.getSnapshot);
  const [corner, setCorner] = useState<Corner>('top-right');
  const next = CORNERS[(CORNERS.indexOf(corner) + 1) % CORNERS.length] ?? 'top-right';
  const top = corner.startsWith('top');
  const hidden = Math.max(0, toasts.length - MAX_VISIBLE);
  return (
    <section
      aria-label="Notifications"
      data-testid="toast-host"
      data-corner={corner}
      className={`toast-dark pointer-events-none fixed z-50 flex w-[min(22rem,calc(100vw-1.5rem))] flex-col gap-2 ${POSITION[corner]}`}
    >
      {toasts.length > 0 && (
        <div
          className={`pointer-events-auto self-end rounded-xl ${top ? 'order-last' : ''}`}
          style={{ backgroundColor: 'rgba(0, 0, 0, 0.8)' }}
        >
          <IconButton
            label={`Move notifications to ${next.replace('-', ' ')}`}
            tip="Move notifications"
            side={top ? 'bottom' : 'top'}
            onClick={() => setCorner(next)}
          >
            <Move size={18} />
          </IconButton>
        </div>
      )}
      <ul
        aria-live="polite"
        className="m-0 flex max-h-[60vh] list-none flex-col gap-2 overflow-y-auto p-0"
      >
        {toasts.slice(-MAX_VISIBLE).map((toast) => (
          <ToastCard key={toast.taskId} toast={toast} bus={bus} />
        ))}
        {hidden > 0 && (
          <li
            className="self-end rounded-full px-3 py-1 text-xs"
            style={{ backgroundColor: 'rgba(0, 0, 0, 0.8)' }}
          >
            {hidden} more {hidden === 1 ? 'notification' : 'notifications'}
          </li>
        )}
      </ul>
    </section>
  );
}
