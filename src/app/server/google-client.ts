import type { CredentialVault } from '../../shared/contracts';

const VAULT_ID = 'app-google-client';
const ID = 'GOOGLE_OAUTH_CLIENT_ID';
const SECRET = 'GOOGLE_OAUTH_CLIENT_SECRET';

export interface GoogleClientStore {
  configured(): Promise<boolean>;
  save(clientId: string, clientSecret: string): Promise<void>;
}

/**
 * The app's registration with Google, entered once in the app by its owner and kept in the
 * encrypted vault. It is placed in `settings`, which the Gmail connector reads when signing in.
 * Values from the environment win.
 */
export function createGoogleClientStore(
  vault: CredentialVault,
  settings: Record<string, string | undefined>,
): GoogleClientStore {
  const apply = (clientId: string, clientSecret: string) => {
    settings[ID] = clientId;
    settings[SECRET] = clientSecret;
  };
  const ready = (async () => {
    if (settings[ID] && settings[SECRET]) return;
    const stored = await vault.get(VAULT_ID);
    if (!stored) return;
    const [clientId, clientSecret] = JSON.parse(stored) as [string, string];
    apply(clientId, clientSecret);
  })().catch(() => undefined);
  return {
    configured: async () => {
      await ready;
      return !!(settings[ID] && settings[SECRET]);
    },
    save: async (clientId, clientSecret) => {
      await ready;
      await vault.put(VAULT_ID, JSON.stringify([clientId, clientSecret]));
      apply(clientId, clientSecret);
    },
  };
}
