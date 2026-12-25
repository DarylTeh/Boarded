import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import type { DatabaseSync } from 'node:sqlite';
import type { CredentialVault } from '../shared/contracts';

/** Key from the environment value, otherwise a generated key file readable only by this user. */
export function loadVaultKey(envValue: string | undefined, keyFile: string): Buffer {
  if (!envValue && !existsSync(keyFile))
    writeFileSync(keyFile, randomBytes(32).toString('base64'), { mode: 0o600, flag: 'wx' });
  const key = Buffer.from(envValue || readFileSync(keyFile, 'utf8'), 'base64');
  if (key.length !== 32) throw new Error('Vault key must be 32 bytes, base64 encoded');
  return key;
}

/** AES-256-GCM with the account id as associated data. */
export function createVault(db: DatabaseSync, key: Buffer): CredentialVault {
  return {
    put: async (accountId, secret) => {
      const iv = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', key, iv).setAAD(Buffer.from(accountId));
      const data = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
      const body = Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64');
      db.prepare('INSERT OR REPLACE INTO secrets (id, body) VALUES (?, ?)').run(accountId, body);
    },
    get: async (accountId) => {
      const row = db.prepare('SELECT body FROM secrets WHERE id = ?').get(accountId);
      if (!row) return null;
      const raw = Buffer.from(String(row['body']), 'base64');
      const decipher = createDecipheriv('aes-256-gcm', key, raw.subarray(0, 12))
        .setAAD(Buffer.from(accountId))
        .setAuthTag(raw.subarray(12, 28));
      return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8');
    },
    delete: async (accountId) => {
      db.prepare('DELETE FROM secrets WHERE id = ?').run(accountId);
    },
  };
}
