import { Inbox, Mail, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { Spinner } from '../components/Spinner';
import type { InboxState } from '../state/useInbox';
import { AccountList } from './AccountList';
import { EmailForm } from './EmailForm';
import { GoogleSetup } from './GoogleSetup';

interface Props {
  inbox: InboxState;
  /** True once this copy of the app is registered with Google. */
  googleSignIn: boolean;
  /** Stores the registration entered in the app. */
  onGoogleSetup?: ((clientId: string, clientSecret: string) => Promise<void>) | undefined;
}

export function ConnectStep({ inbox, googleSignIn, onGoogleSetup }: Props) {
  const [settingUp, setSettingUp] = useState(false);
  const busy = inbox.busy !== null;
  const scanning = Object.values(inbox.scans).some((s) => s.status === 'scanning');
  const signIn = () => void inbox.connect({ provider: 'gmail' });
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <div className="flex flex-col gap-4">
        <div className="card p-5">
          <h3 className="m-0 mb-1 flex items-center gap-2 text-lg">
            <Mail size={20} className="text-accent" aria-hidden="true" /> Gmail
          </h3>
          <p className="m-0 mb-4 text-sm text-muted">
            Sign in with Google in your browser, as you would on any website. BOARDED can only read,
            and only looks for flight emails.
          </p>
          <button
            type="button"
            className="btn btn-primary w-full"
            disabled={busy}
            onClick={() => (googleSignIn ? signIn() : setSettingUp(true))}
          >
            {inbox.busy === 'gmail' ? 'Waiting for Google sign-in…' : 'Sign in with Google'}
          </button>
          {!googleSignIn && settingUp && (
            <GoogleSetup
              busy={busy}
              onSave={async (clientId, clientSecret) => {
                if (!onGoogleSetup) throw new Error('Setup is not available');
                await onGoogleSetup(clientId, clientSecret);
                setSettingUp(false);
                signIn();
              }}
            />
          )}
        </div>
        <details className="card p-0">
          <summary className="cursor-pointer p-5 text-sm">
            Connect another way (Yahoo, iCloud, others)
          </summary>
          <EmailForm busy={busy} onConnect={inbox.connect} />
        </details>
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
          <p role="alert" className="card m-0 flex gap-2 border-danger/50 p-4 text-danger">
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
