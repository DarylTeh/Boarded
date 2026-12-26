import { RefreshCw, Unplug } from 'lucide-react';
import { useState } from 'react';
import type { InboxAccount, Provider } from '../../shared/contracts';
import { IconButton } from '../components/IconButton';
import type { InboxState, ScanState } from '../state/useInbox';

const PROVIDER: Record<Provider, string> = { gmail: 'Gmail', imap: 'IMAP', mock: 'Demo inbox' };
const STATUS: Record<InboxAccount['status'], { label: string; color: string }> = {
  connected: { label: 'Connected', color: 'text-green' },
  needs_auth: { label: 'Sign-in needed', color: 'text-warning' },
  error: { label: 'Error', color: 'text-danger' },
  disconnected: { label: 'Disconnected', color: 'text-muted' },
};

function ScanStatus({ scan, email }: { scan: ScanState; email: string }) {
  if (scan.status === 'failed')
    return (
      <p role="alert" className="m-0 w-full text-sm text-danger">
        {scan.message}
      </p>
    );
  if (scan.status === 'done')
    return <p className="m-0 w-full text-sm text-green">Scan complete.</p>;
  const { processed, total } = scan;
  return (
    <div className="w-full">
      <div
        role="progressbar"
        aria-label={`Scan progress for ${email}`}
        aria-valuemin={0}
        aria-valuemax={total ?? undefined}
        aria-valuenow={total ? processed : undefined}
        className="mb-1 h-1.5 overflow-hidden rounded-full bg-ink/10"
      >
        <div
          className={`h-full rounded-full bg-accent ${total ? '' : 'w-1/3 animate-pulse'}`}
          style={total ? { width: `${Math.min(100, (processed / total) * 100)}%` } : undefined}
        />
      </div>
      <p className="m-0 text-xs text-muted">
        {total ? `Scanning ${processed} of ${total}` : `Scanning, ${processed} checked`}
      </p>
    </div>
  );
}

function AccountRow({ account, inbox }: { account: InboxAccount; inbox: InboxState }) {
  const [confirming, setConfirming] = useState(false);
  const scan = inbox.scans[account.accountId];
  const status = STATUS[account.status];
  const email = account.emailAddress;
  return (
    <li className="card flex flex-wrap items-center gap-2 p-4" data-testid="account-row">
      <div className="min-w-0 flex-1 basis-48">
        <p className="m-0 font-semibold break-all">{email}</p>
        <p className="m-0 flex flex-wrap items-center gap-2 text-xs text-muted">
          {PROVIDER[account.provider]}
          <span className={`badge ${status.color}`}>{status.label}</span>
          {account.lastSyncedAt
            ? `Last synced ${account.lastSyncedAt.slice(0, 10)}`
            : 'Not synced yet'}
        </p>
      </div>
      {confirming ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm">Disconnect this inbox? Flights already imported are kept.</span>
          <button
            type="button"
            className="btn border-danger text-danger"
            autoFocus
            onClick={() => void inbox.disconnect(account.accountId)}
          >
            Yes, disconnect
          </button>
          <button type="button" className="btn" onClick={() => setConfirming(false)}>
            Keep
          </button>
        </div>
      ) : (
        <div className="flex">
          <IconButton
            label={`Sync ${email}`}
            tip="Sync"
            disabled={scan?.status === 'scanning'}
            onClick={() => void inbox.sync(account.accountId)}
          >
            <RefreshCw size={18} />
          </IconButton>
          <IconButton
            label={`Disconnect ${email}`}
            tip="Disconnect"
            onClick={() => setConfirming(true)}
          >
            <Unplug size={18} />
          </IconButton>
        </div>
      )}
      {scan && <ScanStatus scan={scan} email={email} />}
    </li>
  );
}

export function AccountList({ inbox }: { inbox: InboxState }) {
  const accounts = (inbox.accounts ?? []).filter((a) => a.status !== 'disconnected');
  if (!accounts.length)
    return <p className="card m-0 p-6 text-center text-muted">No inbox connected yet.</p>;
  return (
    <ul className="m-0 flex list-none flex-col gap-3 p-0">
      {accounts.map((account) => (
        <AccountRow key={account.accountId} account={account} inbox={inbox} />
      ))}
    </ul>
  );
}
