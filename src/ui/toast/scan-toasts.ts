import type { ScanProgressEvent, ToastEvent } from '../../shared/contracts';

const show = (
  taskId: string,
  kind: Extract<ToastEvent, { action: 'show' }>['kind'],
  title: string,
  message: string | null,
  progress: number | null = null,
): ToastEvent => ({
  action: 'show',
  taskId,
  kind,
  title,
  message: message?.slice(0, 200) ?? null,
  progress,
  dismissible: true,
});

const plural = (n: number, word: string) =>
  `${n.toLocaleString('en-US')} ${word}${n === 1 ? '' : 's'}`;

export function scanToToasts(event: ScanProgressEvent): ToastEvent[] {
  switch (event.type) {
    case 'scan.started':
      // The dismiss clears an earlier user dismissal so a new scan is visible again.
      return [
        { action: 'dismiss', taskId: event.taskId },
        show(event.taskId, 'progress', 'Scanning inbox', 'Looking for flight emails'),
      ];
    case 'scan.progress': {
      const { processed, total } = event;
      const message = total
        ? `${processed} of ${plural(total, 'message')}`
        : `${plural(processed, 'message')} checked`;
      const ratio = total ? Math.min(1, processed / total) : null;
      return [show(event.taskId, 'progress', 'Scanning inbox', message, ratio)];
    }
    case 'scan.completed':
      return [
        show(event.taskId, 'success', 'Scan complete', `${plural(event.found, 'message')} found`),
      ];
    case 'scan.failed':
      return [show(event.taskId, 'error', 'Scan failed', event.error.message)];
    case 'account.connected':
      return [show(`account-${event.accountId}`.slice(0, 200), 'success', 'Inbox connected', null)];
    case 'account.disconnected':
      return [show(`account-${event.accountId}`.slice(0, 200), 'info', 'Inbox disconnected', null)];
    case 'scan.message_found':
      return [];
  }
}
