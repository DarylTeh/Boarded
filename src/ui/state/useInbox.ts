import { useCallback, useEffect, useRef, useState } from 'react';
import type { ConnectRequest, InboxAccount, InboxService } from '../../shared/contracts';
import { safeMessage } from '../errors';
import { scanToToasts } from '../toast/scan-toasts';
import { showToast, type ToastBus } from '../toast/toast-bus';

export interface ScanState {
  status: 'scanning' | 'done' | 'failed';
  processed: number;
  total: number | null;
  found: number;
  message: string | null;
}
const IDLE: ScanState = { status: 'scanning', processed: 0, total: null, found: 0, message: null };

export function useInbox(inbox: InboxService, bus: ToastBus, onScanned: () => void) {
  const [accounts, setAccounts] = useState<InboxAccount[] | null>(null);
  const [scans, setScans] = useState<Record<string, ScanState>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<ConnectRequest['provider'] | null>(null);
  /** Latest scan task per account, so one failure produces one toast. */
  const tasks = useRef(new Map<string, { taskId: string; failed: boolean }>());

  const refresh = useCallback(
    () =>
      inbox.listAccounts().then(
        (list) => setAccounts(list),
        (e: unknown) => {
          setAccounts((a) => a ?? []);
          setError(safeMessage(e, 'Could not load your connected inboxes.'));
        },
      ),
    [inbox],
  );

  const patch = useCallback((id: string, change: Partial<ScanState>) => {
    setScans((s) => ({ ...s, [id]: { ...(s[id] ?? IDLE), ...change } }));
  }, []);

  /** Drops a removed account's scan state, including its still-spinning toast. */
  const forget = useCallback(
    (accountId: string) => {
      const task = tasks.current.get(accountId);
      if (task && !task.failed) bus.publish({ action: 'dismiss', taskId: task.taskId });
      tasks.current.delete(accountId);
      setScans((s) => Object.fromEntries(Object.entries(s).filter(([id]) => id !== accountId)));
    },
    [bus],
  );

  useEffect(() => {
    void refresh();
    return inbox.subscribe((event) => {
      for (const toast of scanToToasts(event)) bus.publish(toast);
      const id = event.accountId;
      if ('taskId' in event)
        tasks.current.set(id, { taskId: event.taskId, failed: event.type === 'scan.failed' });
      if (event.type === 'scan.started') patch(id, IDLE);
      else if (event.type === 'scan.progress')
        patch(id, { status: 'scanning', processed: event.processed, total: event.total });
      else if (event.type === 'scan.completed') {
        patch(id, { status: 'done', found: event.found });
        onScanned();
        void refresh();
      } else if (event.type === 'scan.failed') {
        patch(id, { status: 'failed', message: event.error.message });
        // Pages read before the failure may have added flights.
        onScanned();
        void refresh();
      } else if (event.type !== 'scan.message_found') {
        if (event.type === 'account.disconnected') forget(id);
        void refresh();
      }
    });
  }, [inbox, bus, refresh, patch, forget, onScanned]);

  const sync = useCallback(
    async (accountId: string) => {
      patch(accountId, IDLE);
      tasks.current.delete(accountId);
      try {
        await inbox.sync(accountId);
        setScans((s) => {
          const scan = s[accountId];
          return scan?.status === 'scanning'
            ? { ...s, [accountId]: { ...scan, status: 'done' } }
            : s;
        });
        onScanned();
      } catch (e) {
        const message = safeMessage(e, 'The scan could not be completed.');
        patch(accountId, { status: 'failed', message });
        const task = tasks.current.get(accountId);
        // Replaces the task's progress toast unless a scan.failed event already did.
        if (!task?.failed) {
          const taskId = task?.taskId ?? `sync-${accountId}`.slice(0, 200);
          showToast(bus, taskId, 'error', 'Scan failed', message);
        }
        onScanned();
      }
      await refresh();
    },
    [inbox, bus, patch, refresh, onScanned],
  );

  const connect = useCallback(
    async (request: ConnectRequest): Promise<boolean> => {
      setError(null);
      setBusy(request.provider);
      try {
        const account = await inbox.connect(request);
        await refresh();
        void sync(account.accountId);
        return true;
      } catch (e) {
        setError(safeMessage(e, 'Could not connect. Check the details and try again.'));
        return false;
      } finally {
        setBusy(null);
      }
    },
    [inbox, refresh, sync],
  );

  const disconnect = useCallback(
    async (accountId: string) => {
      setError(null);
      try {
        await inbox.disconnect(accountId);
        forget(accountId);
      } catch (e) {
        setError(safeMessage(e, 'Could not disconnect that inbox.'));
      }
      await refresh();
    },
    [inbox, refresh, forget],
  );

  return { accounts, scans, error, busy, connect, sync, disconnect };
}
export type InboxState = ReturnType<typeof useInbox>;
