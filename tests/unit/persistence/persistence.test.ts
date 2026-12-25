import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createSqliteRepository, createVault, openDatabase } from '../../../src/persistence';

const account = {
  accountId: 'a1',
  provider: 'mock' as const,
  emailAddress: 'alex@example.com',
  status: 'connected' as const,
  connectedAt: '2026-01-01T00:00:00Z',
  lastSyncedAt: null,
  syncCursor: null,
};

describe('persistence', () => {
  it('saves, updates and deletes accounts', async () => {
    const repo = createSqliteRepository(openDatabase(':memory:'));
    await repo.saveAccount(account);
    await repo.saveAccount({ ...account, syncCursor: 'c2' });
    expect((await repo.listAccounts()).map((a) => a.syncCursor)).toEqual(['c2']);
    await repo.deleteAccount('a1');
    expect(await repo.listAccounts()).toEqual([]);
  });

  it('encrypts credentials and removes them on delete', async () => {
    const db = openDatabase(':memory:');
    const vault = createVault(db, randomBytes(32));
    await vault.put('a1', 'app-password-value');
    const stored = String(db.prepare('SELECT body FROM secrets').get()?.['body']);
    expect(Buffer.from(stored, 'base64').toString('utf8')).not.toContain('app-password');
    expect(await vault.get('a1')).toBe('app-password-value');
    await vault.delete('a1');
    expect(await vault.get('a1')).toBeNull();
  });
});
