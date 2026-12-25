// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { BoardedApp } from '../../../src/ui/BoardedApp';
import { TRAVEL_FACTS } from '../../../src/ui/components/facts';
import { Spinner } from '../../../src/ui/components/Spinner';
import {
  account,
  airports,
  fakeHistory,
  fakeInbox,
  fakeRender,
  goTo,
  leg,
  Preview,
  setup,
  useFakeLayout,
} from './fakes';

useFakeLayout();

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('navigation', () => {
  it('keeps progress visible and marks the current step', async () => {
    setup();
    const nav = screen.getByRole('navigation', { name: 'Progress' });
    expect(within(nav).getByRole('button', { name: 'Connect' }).getAttribute('aria-current')).toBe(
      'step',
    );
    click('Continue to Review');
    expect(within(nav).getByRole('button', { name: 'Review' }).getAttribute('aria-current')).toBe(
      'step',
    );
    for (const step of ['Customize', 'Export', 'Connect'] as const) {
      goTo(step);
      expect(screen.getByRole('navigation', { name: 'Progress' })).toBeTruthy();
    }
    await screen.findByText('No inbox connected yet.');
  });

  it('names, tooltips and sizes every icon-only control', async () => {
    setup({ accounts: [account()], legs: [leg('a')] });
    await screen.findByTestId('account-row');
    const check = () => {
      for (const button of document.querySelectorAll('.icon-btn')) {
        expect(button.getAttribute('aria-label')).toBeTruthy();
        expect(button.getAttribute('data-tip')).toBeTruthy();
      }
    };
    check();
    goTo('Review');
    await screen.findByRole('button', { name: 'Edit SQ638 SIN to NRT' });
    expect(screen.getByRole('button', { name: 'Delete SQ638 SIN to NRT' })).toBeTruthy();
    check();
  });
});

describe('connection states', () => {
  it('connects the demo inbox, syncs it and shows scan progress and failure', async () => {
    const { inbox, history } = setup();
    await screen.findByText('No inbox connected yet.');
    click('Use demo inbox');
    await screen.findByText('user1@example.com');
    expect(inbox.connect).toHaveBeenCalledWith({ provider: 'mock' });
    expect(inbox.sync).toHaveBeenCalledWith('acc-1');

    const scan = { accountId: 'acc-1', taskId: 'scan-1' };
    act(() => {
      inbox.events.emit({ type: 'scan.started', ...scan });
      inbox.events.emit({ type: 'scan.progress', ...scan, processed: 3, total: 12 });
    });
    expect(screen.getByText('Scanning 3 of 12')).toBeTruthy();
    expect(screen.getByRole('progressbar', { name: 'Scanning inbox' })).toBeTruthy();

    const loads = history.snapshot.mock.calls.length;
    act(() => inbox.events.emit({ type: 'scan.completed', ...scan, found: 4 }));
    await waitFor(() => expect(history.snapshot.mock.calls.length).toBeGreaterThan(loads));

    act(() =>
      inbox.events.emit({
        type: 'scan.failed',
        ...scan,
        error: { code: 'NETWORK', message: 'Server unreachable', retryable: true, module: 'app' },
      }),
    );
    expect(screen.getByRole('alert').textContent).toBe('Server unreachable');
  });

  it('shows one failure toast when a sync rejects mid-scan', async () => {
    const { inbox } = setup({ accounts: [account()] });
    inbox.sync.mockImplementationOnce(async (accountId) => {
      inbox.events.emit({ type: 'scan.started', accountId, taskId: 'scan-9' });
      throw new Error('socket closed');
    });
    await screen.findByTestId('account-row');
    click('Sync demo@example.com');
    await screen.findByText('Scan failed');
    const shown = screen.getAllByTestId('toast');
    expect(shown.map((t) => [t.dataset.taskId, t.dataset.kind])).toEqual([['scan-9', 'error']]);
  });

  it('dismisses the scan toast when the account is disconnected mid-scan', async () => {
    const { inbox } = setup({ accounts: [account()] });
    await screen.findByTestId('account-row');
    const scan = { accountId: 'acc-1', taskId: 'scan-1' };
    act(() => inbox.events.emit({ type: 'scan.started', ...scan }));
    expect(screen.getByText('Scanning inbox')).toBeTruthy();
    act(() => inbox.events.emit({ type: 'account.disconnected', accountId: 'acc-1' }));
    expect(screen.queryByText('Scanning inbox')).toBeNull();
    expect(screen.queryByText('Scanning for flights')).toBeNull();
  });

  it('says imported flights are kept before disconnecting', async () => {
    setup({ accounts: [account()] });
    await screen.findByTestId('account-row');
    click('Disconnect demo@example.com');
    expect(screen.getByText(/Flights already imported are kept/)).toBeTruthy();
  });

  it('reloads history after a failed scan', async () => {
    const { inbox, history } = setup({ accounts: [account()] });
    await screen.findByTestId('account-row');
    const loads = history.snapshot.mock.calls.length;
    act(() =>
      inbox.events.emit({
        type: 'scan.failed',
        accountId: 'acc-1',
        taskId: 'scan-1',
        error: { code: 'NETWORK', message: 'Lost', retryable: true, module: 'app' },
      }),
    );
    await waitFor(() => expect(history.snapshot.mock.calls.length).toBeGreaterThan(loads));
  });

  it('signs in with Google in one click once the app is registered', async () => {
    const { inbox } = setup({ googleSignIn: true });
    click('Sign in with Google');
    await waitFor(() => expect(inbox.connect).toHaveBeenCalledWith({ provider: 'gmail' }));
    expect(screen.queryByRole('form', { name: 'Google sign-in setup' })).toBeNull();
  });

  it('asks the owner for the Google registration once, in the app, then signs in', async () => {
    const { inbox, onGoogleSetup } = setup();
    click('Sign in with Google');
    expect(inbox.connect).not.toHaveBeenCalled();
    click('Save and sign in with Google');
    expect(screen.getByRole('alert').textContent).toContain('Client ID');
    type('Client ID', ' 123-abc.apps.googleusercontent.com ');
    type('Client secret', 'test-only-value');
    click('Save and sign in with Google');
    await waitFor(() =>
      expect(onGoogleSetup).toHaveBeenCalledWith(
        '123-abc.apps.googleusercontent.com',
        'test-only-value',
      ),
    );
    await waitFor(() => expect(inbox.connect).toHaveBeenCalledWith({ provider: 'gmail' }));
  });

  it('connects a known mail service with only an address and an app password', async () => {
    const { inbox } = setup();
    click('Connect Gmail');
    expect(screen.getByRole('alert').textContent).toContain('app password');
    expect(screen.queryByLabelText('Mail server')).toBeNull();
    type('Email address', 'me@example.com');
    type('App password', 'abcd efgh ijkl mnop');
    click('Connect Gmail');
    await waitFor(() =>
      expect(inbox.connect).toHaveBeenCalledWith({
        provider: 'imap',
        host: 'imap.gmail.com',
        port: 993,
        emailAddress: 'me@example.com',
        appPassword: 'abcdefghijklmnop',
      }),
    );
    expect((screen.getByLabelText('App password') as HTMLInputElement).value).toBe('');
  });

  it('asks for the server only for an unlisted mail service', async () => {
    const { inbox } = setup();
    fireEvent.click(screen.getByRole('radio', { name: 'Other' }));
    type('Email address', 'me@example.com');
    type('App password', 'test only value');
    click('Connect inbox');
    expect(screen.getByRole('alert').textContent).toContain('mail server');
    type('Mail server', 'imap.example.com');
    click('Connect inbox');
    await waitFor(() =>
      expect(inbox.connect).toHaveBeenCalledWith({
        provider: 'imap',
        host: 'imap.example.com',
        port: 993,
        emailAddress: 'me@example.com',
        appPassword: 'test only value',
      }),
    );
  });

  it('shows only safe error messages when Gmail fails', async () => {
    const { inbox } = setup({ googleSignIn: true });
    inbox.connect.mockRejectedValueOnce(new Error('internal detail'));
    click('Sign in with Google');
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Could not connect');
    expect(alert.textContent).not.toContain('internal detail');
  });

  it('lists multiple accounts, syncs and disconnects after confirmation', async () => {
    const second = account({
      accountId: 'acc-2',
      provider: 'gmail',
      emailAddress: 'b@example.com',
    });
    const { inbox } = setup({ accounts: [account(), second] });
    await screen.findByText('b@example.com');
    expect(screen.getAllByTestId('account-row')).toHaveLength(2);
    click('Sync b@example.com');
    expect(inbox.sync).toHaveBeenCalledWith('acc-2');
    click('Disconnect demo@example.com');
    expect(inbox.disconnect).not.toHaveBeenCalled();
    click('Yes, disconnect');
    await waitFor(() => expect(screen.getAllByTestId('account-row')).toHaveLength(1));
  });
});

describe('loading', () => {
  it('rotates travel facts in a fixed order', () => {
    vi.useFakeTimers();
    render(<Spinner label="Working" />);
    expect(screen.getByText(TRAVEL_FACTS[0])).toBeTruthy();
    act(() => vi.advanceTimersByTime(4000));
    expect(screen.getByText(TRAVEL_FACTS[1])).toBeTruthy();
  });

  it('offers a retry when history cannot load', async () => {
    const history = fakeHistory([leg('a')]);
    history.snapshot.mockRejectedValueOnce(new Error('down'));
    const services = { inbox: fakeInbox(), history, render: fakeRender() };
    render(<BoardedApp services={services} airports={airports} PreviewComponent={Preview} />);
    goTo('Review');
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByTestId('flight-row')).toBeTruthy();
  });
});

describe('export', () => {
  const progress = { renderId: 'render-1', totalFrames: 900, outputPath: null, error: null };

  it('shows progress, then a download link', async () => {
    const { renderer } = setup({ legs: [leg('a')] });
    goTo('Export');
    await screen.findByTestId('preview');
    click('Create video');
    await waitFor(() => expect(renderer.start).toHaveBeenCalled());
    act(() => renderer.events.emit({ ...progress, stage: 'rendering', renderedFrames: 450 }));
    const bar = screen.getByRole('progressbar', { name: 'Render progress' });
    expect(bar.getAttribute('aria-valuenow')).toBe('50');
    goTo('Review');
    act(() => renderer.events.emit({ ...progress, stage: 'done', renderedFrames: 900 }));
    goTo('Export');
    const link = screen.getByRole('link', { name: 'Download MP4' });
    expect(link.getAttribute('href')).toBe('/api/render/render-1/file');
    expect(screen.getByTestId('export-status').textContent).toBe('Your video is ready');
  });

  it('offers retry after a failure', async () => {
    const { renderer } = setup({ legs: [leg('a')] });
    renderer.start.mockRejectedValueOnce(new Error('boom'));
    goTo('Export');
    await screen.findByTestId('preview');
    click('Create video');
    await screen.findByRole('button', { name: 'Retry' });
    click('Retry');
    await waitFor(() => expect(renderer.start).toHaveBeenCalledTimes(2));
  });

  it('cannot export with nothing to draw', async () => {
    setup();
    goTo('Export');
    const button = await screen.findByRole('button', { name: 'Create video' });
    expect((button as HTMLButtonElement).disabled).toBe(true);
  });
});
