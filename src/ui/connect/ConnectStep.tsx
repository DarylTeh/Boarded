import { Inbox, Mail, TriangleAlert } from 'lucide-react';
import { Spinner } from '../components/Spinner';
import type { InboxState } from '../state/useInbox';
import { AccountList } from './AccountList';
import { ImapForm } from './ImapForm';

export function ConnectStep({ inbox }: { inbox: InboxState }) {
  const busy = inbox.busy !== null;
  const scanning = Object.values(inbox.scans).some((s) => s.status === 'scanning');
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <div className="flex flex-col gap-4">
        <div className="card p-5">
          <h3 className="m-0 mb-1 flex items-center gap-2 text-lg">
            <Mail size={20} className="text-pink" aria-hidden="true" /> Gmail
          </h3>
          <p className="m-0 mb-4 text-sm text-muted">
            Read-only access. Only likely flight emails are searched.
          </p>
          <button
            type="button"
            className="btn btn-primary w-full"
            disabled={busy}
            onClick={() => void inbox.connect({ provider: 'gmail' })}
          >
            {inbox.busy === 'gmail' ? 'Connecting…' : 'Connect Gmail'}
          </button>
        </div>
        <ImapForm busy={busy} onConnect={inbox.connect} />
        <div className="card flex flex-wrap items-center justify-between gap-3 p-5">
          <p className="m-0 text-sm text-muted">Just looking? Try it with made-up flight emails.</p>
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={() => void inbox.connect({ provider: 'mock' })}
          >
            <Inbox size={16} aria-hidden="true" /> Use demo inbox
          </button>
        </div>
      </div>
      <section aria-label="Connected inboxes" className="flex flex-col gap-3">
        <h3 className="m-0 text-lg">Connected inboxes</h3>
        {inbox.error && (
          <p role="alert" className="card m-0 flex gap-2 border-pink/50 p-4 text-pink">
            <TriangleAlert size={18} className="flex-none" aria-hidden="true" />
            {inbox.error}
          </p>
        )}
        {inbox.accounts === null ? (
          <Spinner label="Checking connected inboxes" />
        ) : (
          <AccountList inbox={inbox} />
        )}
        {scanning && <Spinner label="Scanning for flights" />}
      </section>
    </div>
  );
}
