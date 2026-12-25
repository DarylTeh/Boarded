import { ExternalLink, Mail } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { ConnectRequest } from '../../shared/contracts';
import { MAIL_PROVIDERS, type MailProvider } from './mail-providers';

interface Props {
  busy: boolean;
  onConnect: (request: ConnectRequest) => Promise<boolean>;
}

function Steps({ provider }: { provider: MailProvider }) {
  return (
    <ol className="m-0 mb-4 flex list-decimal flex-col gap-2 pl-5 text-sm">
      {provider.steps.map((step) => (
        <li key={step.text}>
          {step.text}{' '}
          {step.link && (
            <a
              className="inline-flex items-center gap-1 text-accent underline"
              href={step.link.href}
              target="_blank"
              rel="noopener noreferrer"
            >
              {step.link.label}
              <ExternalLink size={12} aria-hidden="true" />
            </a>
          )}
        </li>
      ))}
    </ol>
  );
}

/** Connects a mailbox with an app password. The user never has to know what IMAP is. */
export function EmailForm({ busy, onConnect }: Props) {
  const [id, setId] = useState<MailProvider['id']>('gmail');
  const [host, setHost] = useState('');
  const [port, setPort] = useState('993');
  const [emailAddress, setEmail] = useState('');
  const [appPassword, setPassword] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const provider = MAIL_PROVIDERS.find((p) => p.id === id) ?? (MAIL_PROVIDERS[0] as MailProvider);
  const custom = provider.host === null;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const server = provider.host ?? host.trim();
    const portNumber = custom ? Number(port) : provider.port;
    // Providers show app passwords in spaced groups; the spaces are not part of them.
    const password = custom ? appPassword : appPassword.replace(/\s+/g, '');
    if (!emailAddress.includes('@') || !password)
      return setProblem('Enter your email address and the app password.');
    if (!server) return setProblem('Enter the mail server name.');
    if (!Number.isInteger(portNumber) || portNumber < 1 || portNumber > 65535)
      return setProblem('Port must be a number from 1 to 65535.');
    setProblem(null);
    // The password leaves component state as soon as it is handed to the service.
    setPassword('');
    await onConnect({
      provider: 'imap',
      host: server,
      port: portNumber,
      emailAddress: emailAddress.trim(),
      appPassword: password,
    });
  };

  return (
    <form
      aria-label="Connect your email"
      noValidate
      onSubmit={submit}
      className="border-t border-line p-5"
    >
      <h3 className="m-0 mb-1 flex items-center gap-2 text-lg">
        <Mail size={20} className="text-accent" aria-hidden="true" /> Connect your email
      </h3>
      <p className="m-0 mb-4 text-sm text-muted">
        BOARDED only looks for flight emails, never changes your mailbox, and keeps everything on
        this computer.
      </p>
      <div role="radiogroup" aria-label="Email service" className="mb-4 flex flex-wrap gap-2">
        {MAIL_PROVIDERS.map((p) => (
          <button
            key={p.id}
            type="button"
            role="radio"
            aria-checked={p.id === id}
            className={`btn ${p.id === id ? 'border-accent text-accent' : ''}`}
            onClick={() => {
              setId(p.id);
              setProblem(null);
            }}
          >
            {p.label}
          </button>
        ))}
      </div>
      <Steps provider={provider} />
      <div className="grid grid-cols-[minmax(0,1fr)_6rem] gap-3">
        {custom && (
          <>
            <label className="field">
              Mail server
              <input
                className="input"
                value={host}
                placeholder="imap.example.com"
                autoComplete="off"
                onChange={(e) => setHost(e.target.value)}
              />
            </label>
            <label className="field">
              Port
              <input
                className="input"
                inputMode="numeric"
                value={port}
                onChange={(e) => setPort(e.target.value)}
              />
            </label>
          </>
        )}
        <label className="field col-span-2">
          Email address
          <input
            className="input"
            type="email"
            value={emailAddress}
            autoComplete="username"
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label className="field col-span-2">
          App password
          <input
            className="input"
            type="password"
            value={appPassword}
            autoComplete="off"
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
      </div>
      {problem && (
        <p role="alert" className="mt-3 mb-0 text-sm text-danger">
          {problem}
        </p>
      )}
      <button type="submit" className="btn btn-primary mt-4 w-full" disabled={busy}>
        {busy ? 'Connecting…' : `Connect ${custom ? 'inbox' : provider.label}`}
      </button>
      <p className="m-0 mt-3 text-xs text-muted">
        The app password is stored encrypted on this computer. You can remove it in your mail
        account at any time. Outlook and Hotmail do not allow this kind of connection.
      </p>
    </form>
  );
}
