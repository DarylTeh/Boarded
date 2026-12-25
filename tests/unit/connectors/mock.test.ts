import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createInboxService } from '../../../src/connectors';
import { AppErrorSchema, ScanProgressEventSchema } from '../../../src/shared/contracts';
import { harness } from './harness';

async function connectBoth(h: ReturnType<typeof harness>) {
  const first = await h.service.connect({ provider: 'mock' });
  const second = await h.service.connect({ provider: 'mock' });
  return [first, second] as const;
}

describe('inbox service with the mock provider', () => {
  it('connects each mock account once', async () => {
    const h = harness();
    const [first, second] = await connectBoth(h);
    expect(first.accountId).not.toBe(second.accountId);
    expect((await h.service.connect({ provider: 'mock' })).accountId).toBe(first.accountId);
    expect(await h.service.listAccounts()).toHaveLength(2);
  });

  it('delivers every message with content, emits events and syncs incrementally', async () => {
    const h = harness({ pageSize: 3 });
    for (const account of await connectBoth(h)) await h.service.sync(account.accountId);
    const total = readdirSync('data/mock-inbox').length;
    expect(h.received).toHaveLength(total);
    expect(h.storedRefs()).toBe(total);
    expect(h.received.every((m) => m.content.text || m.content.html)).toBe(true);
    for (const event of h.events) ScanProgressEventSchema.parse(event);
    expect(h.events.filter((e) => e.type === 'scan.completed')).toHaveLength(2);
    const [account] = await h.service.listAccounts();
    expect(account?.lastSyncedAt).not.toBeNull();
    expect(account?.syncCursor).not.toBeNull();

    h.received.length = 0;
    await h.service.sync(account?.accountId ?? '');
    expect(h.received).toEqual([]);
  });

  it('shares one scan between concurrent sync calls', async () => {
    const h = harness();
    const { accountId } = await h.service.connect({ provider: 'mock' });
    await Promise.all([h.service.sync(accountId), h.service.sync(accountId)]);
    expect(h.events.filter((e) => e.type === 'scan.started')).toHaveLength(1);
  });

  it('keeps the cursor and reports a safe AppError when processing fails', async () => {
    const h = harness(
      {},
      {
        onMessages: async () => {
          throw new Error('secret email body');
        },
      },
    );
    const { accountId } = await h.service.connect({ provider: 'mock' });
    const failure = await h.service.sync(accountId).catch((e: unknown) => e);
    expect(AppErrorSchema.parse(failure)).toMatchObject({ code: 'UNKNOWN', module: 'connectors' });
    const failed = h.events.find((e) => e.type === 'scan.failed');
    expect(JSON.stringify(failed)).not.toContain('secret email body');
    const [account] = await h.service.listAccounts();
    expect(account).toMatchObject({ status: 'error', syncCursor: null });
  });

  it('removes the account and its refs on disconnect', async () => {
    const h = harness();
    const { accountId } = await h.service.connect({ provider: 'mock' });
    await h.service.sync(accountId);
    await h.service.disconnect(accountId);
    expect(await h.service.listAccounts()).toEqual([]);
    expect(h.storedRefs()).toBe(0);
    expect(h.events.at(-1)).toEqual({ type: 'account.disconnected', accountId });
  });

  it('does not bring an account back when disconnected during a scan', async () => {
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    let pages = 0;
    const h = harness(
      { pageSize: 1 },
      {
        onMessages: async () => {
          pages++;
          await gate;
        },
      },
    );
    const { accountId } = await h.service.connect({ provider: 'mock' });
    const scan = h.service.sync(accountId);
    await expect.poll(() => pages).toBe(1);
    const gone = h.service.disconnect(accountId);
    release();
    await Promise.all([scan, gone]);
    expect(pages).toBe(1);
    expect(await h.service.listAccounts()).toEqual([]);
    expect(h.storedRefs()).toBe(0);
  });

  it('rejects syncing an unknown account', async () => {
    await expect(harness().service.sync('nobody')).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('is exposed through createInboxService', async () => {
    const h = harness();
    const service = createInboxService({
      repository: h.repository,
      vault: h.vault,
      mockDirectory: 'data/mock-inbox',
      env: {},
      openExternal: () => undefined,
      onMessages: async () => undefined,
    });
    await expect(service.connect({ provider: 'gmail' })).rejects.toMatchObject({
      code: 'VALIDATION',
    });
  });
});
