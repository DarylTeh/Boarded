import { Server } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { ConnectRequest } from '../../shared/contracts';

interface Props {
  busy: boolean;
  onConnect: (request: ConnectRequest) => Promise<boolean>;
}

export function ImapForm({ busy, onConnect }: Props) {
  const [host, setHost] = useState('');
  const [port, setPort] = useState('993');
  const [emailAddress, setEmail] = useState('');
  const [appPassword, setPassword] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const portNumber = Number(port);
    if (!host.trim() || !emailAddress.includes('@') || !appPassword)
      return setProblem('Enter the server, your email address and an app password.');
    if (!Number.isInteger(portNumber) || portNumber < 1 || portNumber > 65535)
      return setProblem('Port must be a number from 1 to 65535.');
    setProblem(null);
    const request = { host: host.trim(), port: portNumber, emailAddress: emailAddress.trim() };
    // The password leaves component state as soon as it is handed to the service.
    setPassword('');
    await onConnect({ provider: 'imap', ...request, appPassword });
  };

  return (
    <form aria-label="IMAP connection" noValidate onSubmit={submit} className="card p-5">
      <h3 className="m-0 mb-1 flex items-center gap-2 text-lg">
        <Server size={20} className="text-violet" aria-hidden="true" /> Other inbox (IMAP)
      </h3>
      <p className="m-0 mb-4 text-sm text-muted">
        Use an app password from your mail provider, not your normal password.
      </p>
      <div className="grid grid-cols-[minmax(0,1fr)_6rem] gap-3">
        <label className="field">
          IMAP host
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
        <p role="alert" className="mt-3 mb-0 text-sm text-pink">
          {problem}
        </p>
      )}
      <button type="submit" className="btn mt-4 w-full" disabled={busy}>
        {busy ? 'Connecting…' : 'Connect IMAP inbox'}
      </button>
    </form>
  );
}
