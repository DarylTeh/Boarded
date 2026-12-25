// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { scanToToasts } from '../../../src/ui/toast/scan-toasts';
import { createToastBus, showToast } from '../../../src/ui/toast/toast-bus';
import { AUTO_DISMISS_MS, ToastHost } from '../../../src/ui/toast/ToastHost';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const mount = () => {
  const bus = createToastBus();
  render(<ToastHost bus={bus} />);
  return bus;
};
const toasts = () => screen.queryAllByTestId('toast');
const scan = { accountId: 'a', taskId: 't1' };

describe('Toast Bus', () => {
  it('uses an 80% black background', () => {
    const bus = mount();
    act(() => showToast(bus, 't', 'info', 'Hello'));
    expect(toasts()[0]?.style.backgroundColor).toBe('rgba(0, 0, 0, 0.8)');
  });

  it('updates one toast per taskId with live progress', () => {
    const bus = mount();
    act(() => showToast(bus, 't', 'progress', 'Scanning', null, 0.1));
    act(() => showToast(bus, 't', 'progress', 'Scanning', null, 0.6));
    expect(toasts()).toHaveLength(1);
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('60');
  });

  it('keeps a dismissed task hidden until it finishes', () => {
    const bus = mount();
    act(() => showToast(bus, 't', 'progress', 'Scanning', null, 0.1));
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss notification: Scanning' }));
    act(() => showToast(bus, 't', 'progress', 'Scanning', null, 0.5));
    expect(toasts()).toHaveLength(0);
    act(() => showToast(bus, 't', 'success', 'Done'));
    expect(toasts()).toHaveLength(1);
  });

  it('shows a rescan again after the user dismissed the previous one', () => {
    const bus = mount();
    const publish = () =>
      act(() => scanToToasts({ type: 'scan.started', ...scan }).forEach((t) => bus.publish(t)));
    publish();
    act(() => bus.dismiss('t1'));
    publish();
    expect(toasts()).toHaveLength(1);
  });

  it('docks to each corner and does not block the page', () => {
    const bus = mount();
    act(() => showToast(bus, 't', 'error', 'Failed'));
    const host = screen.getByTestId('toast-host');
    expect(host.className).toContain('pointer-events-none');
    const corners = [host.dataset.corner];
    for (let i = 0; i < 3; i++) {
      fireEvent.click(screen.getByRole('button', { name: /Move notifications/ }));
      corners.push(host.dataset.corner);
    }
    expect(corners).toEqual(['top-right', 'bottom-right', 'bottom-left', 'top-left']);
  });

  it('starts below the header and shows at most two at a time', () => {
    const bus = mount();
    act(() => ['a', 'b', 'c'].forEach((id) => showToast(bus, id, 'error', id)));
    expect(screen.getByTestId('toast-host').className).toContain('top-[7.5rem]');
    expect(toasts().map((t) => t.dataset.taskId)).toEqual(['b', 'c']);
    expect(screen.getByText('1 more notification')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss notification: c' }));
    expect(toasts().map((t) => t.dataset.taskId)).toEqual(['a', 'b']);
  });

  it('clears success toasts after a delay but keeps errors', () => {
    vi.useFakeTimers();
    const bus = mount();
    act(() => showToast(bus, 's', 'success', 'Saved'));
    act(() => showToast(bus, 'e', 'error', 'Failed'));
    act(() => vi.advanceTimersByTime(AUTO_DISMISS_MS));
    expect(toasts().map((t) => t.dataset.taskId)).toEqual(['e']);
  });

  it('maps scan events to toasts', () => {
    const [progress] = scanToToasts({ type: 'scan.progress', ...scan, processed: 5, total: null });
    expect(progress).toMatchObject({ kind: 'progress', progress: null, taskId: 't1' });
    const [done] = scanToToasts({ type: 'scan.completed', ...scan, found: 1 });
    expect(done).toMatchObject({ kind: 'success', message: '1 message found' });
    expect(scanToToasts({ type: 'scan.message_found', ...scan, messageId: 'm' })).toEqual([]);
  });
});
