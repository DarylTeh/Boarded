/** Browser composition root. */
import { lazy, Suspense, useEffect, useState } from 'react';
import type { AirportDirectory, RendererInput } from '../shared/contracts';
import { createAirportDirectory } from '../shared/utils/airport-directory';
import { BoardedApp } from '../ui';
import {
  fetchAirports,
  fetchConfig,
  historyClient,
  inboxClient,
  renderClient,
  saveGoogleClient,
} from './client';

const VideoPreview = lazy(async () => ({
  default: (await import('../renderer/preview')).VideoPreview,
}));

const Preview = ({ input }: { input: RendererInput }) => (
  <Suspense fallback={<p role="status">Loading preview…</p>}>
    <VideoPreview input={input} />
  </Suspense>
);

const services = { inbox: inboxClient, history: historyClient, render: renderClient };

export function App() {
  const [airports, setAirports] = useState<AirportDirectory | null>(null);
  const [failed, setFailed] = useState(false);
  const [googleSignIn, setGoogleSignIn] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    fetchAirports().then(
      (list) => setAirports(createAirportDirectory(list)),
      () => setFailed(true),
    );
    // Without this answer the Google button simply stays hidden.
    fetchConfig().then(
      (config) => setGoogleSignIn(config.googleSignIn),
      () => undefined,
    );
  }, [attempt]);

  if (failed)
    return (
      <main role="alert">
        <p>The local BOARDED server is not reachable.</p>
        <button
          type="button"
          onClick={() => {
            setFailed(false);
            setAttempt((n) => n + 1);
          }}
        >
          Retry
        </button>
      </main>
    );
  if (!airports) return <main role="status">Loading BOARDED…</main>;
  return (
    <BoardedApp
      services={services}
      airports={airports}
      PreviewComponent={Preview}
      googleSignIn={googleSignIn}
      onGoogleSetup={async (clientId, clientSecret) => {
        await saveGoogleClient(clientId, clientSecret);
        setGoogleSignIn(true);
      }}
    />
  );
}
