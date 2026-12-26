import { ExternalLink } from 'lucide-react';
import { useState, type FormEvent } from 'react';

const STEPS: { text: string; label: string; href: string }[] = [
  {
    text: 'Create a Google Cloud project (any name).',
    label: 'Create project',
    href: 'https://console.cloud.google.com/projectcreate',
  },
  {
    text: 'Turn on the Gmail API for it.',
    label: 'Open Gmail API',
    href: 'https://console.cloud.google.com/apis/library/gmail.googleapis.com',
  },
  {
    text: 'Set up the sign-in screen: choose External and add your own Gmail address as a test user.',
    label: 'Open sign-in screen setup',
    href: 'https://console.cloud.google.com/auth/overview',
  },
  {
    text: 'Create a client of type "Desktop app", then copy its Client ID and Client secret here.',
    label: 'Create client',
    href: 'https://console.cloud.google.com/auth/clients',
  },
];

interface Props {
  busy: boolean;
  /** Stores the registration, then starts the Google sign-in. */
  onSave: (clientId: string, clientSecret: string) => Promise<void>;
}

/** One-time step for the owner of this copy of BOARDED. People who sign in never see it again. */
export function GoogleSetup({ busy, onSave }: Props) {
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const id = clientId.trim();
    const secret = clientSecret.trim();
    if (!id.endsWith('.apps.googleusercontent.com') || !secret)
      return setProblem('Paste both values. The Client ID ends in ".apps.googleusercontent.com".');
    setProblem(null);
    setClientSecret('');
    try {
      await onSave(id, secret);
    } catch {
      setProblem('Could not save. Check the two values and try again.');
    }
  };

  return (
    <form
      aria-label="Google sign-in setup"
      noValidate
      onSubmit={submit}
      className="mt-4 border-t border-line pt-4"
    >
      <p className="m-0 mb-3 text-sm">
        One-time setup. Google only lets an app read Gmail once the app is registered with Google.
        Do this once and everyone using this copy just signs in.
      </p>
      <ol className="m-0 mb-4 flex list-decimal flex-col gap-2 pl-5 text-sm">
        {STEPS.map((step) => (
          <li key={step.href}>
            {step.text}{' '}
            <a
              className="inline-flex items-center gap-1 text-accent underline"
              href={step.href}
              target="_blank"
              rel="noopener noreferrer"
            >
              {step.label}
              <ExternalLink size={12} aria-hidden="true" />
            </a>
          </li>
        ))}
      </ol>
      <div className="grid gap-3">
        <label className="field">
          Client ID
          <input
            className="input font-mono"
            value={clientId}
            autoComplete="off"
            onChange={(e) => setClientId(e.target.value)}
          />
        </label>
        <label className="field">
          Client secret
          <input
            className="input font-mono"
            type="password"
            value={clientSecret}
            autoComplete="off"
            onChange={(e) => setClientSecret(e.target.value)}
          />
        </label>
      </div>
      {problem && (
        <p role="alert" className="mt-3 mb-0 text-sm text-danger">
          {problem}
        </p>
      )}
      <button type="submit" className="btn btn-primary mt-4 w-full" disabled={busy}>
        Save and sign in with Google
      </button>
    </form>
  );
}
