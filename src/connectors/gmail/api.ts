import { gmail } from '@googleapis/gmail';
import { CodeChallengeMethod, OAuth2Client } from 'google-auth-library';

export const GMAIL_SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';

export interface GmailMessage {
  id?: string | null;
  threadId?: string | null;
  internalDate?: string | null;
  sizeEstimate?: number | null;
  raw?: string | null;
  payload?: { headers?: { name?: string | null; value?: string | null }[] };
}

/** The read-only slice of the Gmail API this connector uses. */
export interface GmailApi {
  getProfile(): Promise<{ emailAddress?: string | null }>;
  list(params: {
    q: string;
    maxResults: number;
    pageToken?: string;
  }): Promise<{ messages?: { id?: string | null }[]; nextPageToken?: string | null }>;
  get(params: {
    id: string;
    format: 'metadata' | 'raw';
    metadataHeaders?: string[];
  }): Promise<GmailMessage>;
}

export interface GmailAuth {
  consentUrl(params: { state: string; codeChallenge: string }): string;
  exchange(
    code: string,
    codeVerifier: string,
  ): Promise<{ refreshToken: string | null; scope: string }>;
  /** An API client authorized by the given refresh token. */
  api(refreshToken: string): GmailApi;
}

export type GmailAuthFactory = (clientId: string, secret: string, redirectUri: string) => GmailAuth;

export const createGmailAuth: GmailAuthFactory = (clientId, clientSecret, redirectUri) => {
  const client = () => new OAuth2Client({ clientId, clientSecret, redirectUri });
  const oauth = client();
  return {
    consentUrl: ({ state, codeChallenge }) =>
      oauth.generateAuthUrl({
        access_type: 'offline',
        prompt: 'consent',
        scope: [GMAIL_SCOPE],
        state,
        code_challenge: codeChallenge,
        code_challenge_method: CodeChallengeMethod.S256,
      }),
    exchange: async (code, codeVerifier) => {
      const { tokens } = await oauth.getToken({ code, codeVerifier });
      oauth.setCredentials(tokens);
      return { refreshToken: tokens.refresh_token ?? null, scope: tokens.scope ?? '' };
    },
    api: (refreshToken) => {
      const auth = client();
      auth.setCredentials({ refresh_token: refreshToken });
      // Retries are handled by withRetry, so the transport's own are off.
      const service = gmail({ version: 'v1', auth, retry: false, timeout: 30_000 });
      const userId = 'me';
      return {
        getProfile: async () => (await service.users.getProfile({ userId })).data,
        list: async (params) => (await service.users.messages.list({ userId, ...params })).data,
        get: async (params) => (await service.users.messages.get({ userId, ...params })).data,
      };
    },
  };
};
