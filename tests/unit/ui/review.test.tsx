// @vitest-environment jsdom
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { FlightLeg } from '../../../src/shared/contracts';
import { goTo, leg, setup, time, useFakeLayout } from './fakes';

useFakeLayout();

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
const type = (label: string, value: string) =>
  fireEvent.change(field(label), { target: { value } });
const rows = () => screen.queryAllByTestId('flight-row');
const ctrlZ = (target: Element | Window = window) =>
  fireEvent.keyDown(target, { key: 'z', ctrlKey: true });

async function review(legs: FlightLeg[]) {
  const services = setup({ legs });
  goTo('Review');
  await screen.findByRole('button', { name: 'Add flight' });
  return services;
}

describe('history list', () => {
  it('groups by month, newest first, one row per leg', async () => {
    await review([
      leg('old', { departureTime: time('2025-01-05') }),
      leg('new', { departureTime: time('2026-07-01') }),
      leg('mid', { departureTime: time('2026-07-01', '01:00') }),
    ]);
    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([
      '2026-072 flights',
      '2025-011 flight',
    ]);
    expect(rows().map((r) => r.dataset.legId)).toEqual(['new', 'mid', 'old']);
  });

  it('orders a month by departure instant, falling back to local time', async () => {
    const at = (clock: string, utc: string | null) => ({
      departureTime: { ...time('2026-03-10', clock), utc },
    });
    await review([
      leg('local-late', at('23:00', '2026-03-10T08:00:00Z')),
      leg('local-early', at('01:00', '2026-03-10T11:00:00Z')),
      leg('no-utc', at('09:00', null)),
    ]);
    expect(rows().map((r) => r.dataset.legId)).toEqual(['local-early', 'no-utc', 'local-late']);
  });

  it('virtualizes 10,000 flights', async () => {
    await review(Array.from({ length: 10_000 }, (_, i) => leg(`l${i}`)));
    expect(screen.getByText('10,000 of 10,000 flights')).toBeTruthy();
    expect(rows().length).toBeGreaterThan(0);
    expect(rows().length).toBeLessThan(30);
  });

  it('shows review warnings and keeps cancelled and superseded flights visible', async () => {
    await review([
      leg('partial', {
        flightNumber: null,
        needsReview: true,
        missingFields: ['flightNumber'],
      }),
      leg('gone', { status: 'cancelled', flightNumber: 'SQ1' }),
      leg('old', { status: 'superseded', flightNumber: 'SQ2' }),
      leg('odd', { arrivalAirport: 'ZZZ', flightNumber: 'SQ3' }),
    ]);
    expect(rows()).toHaveLength(4);
    expect(screen.getByText(/Missing flight number/)).toBeTruthy();
    expect(screen.getByText(/Unknown airport ZZZ/)).toBeTruthy();
    const status = (flight: string) =>
      screen.getByLabelText<HTMLSelectElement>(new RegExp(`^Status of ${flight} `)).value;
    expect(status('SQ1')).toBe('cancelled');
    expect(status('SQ2')).toBe('superseded');
    click('Needs review (1)');
    expect(rows()).toHaveLength(1);
  });

  it('asks the user to confirm a status read from an email, by tick or by correcting it', async () => {
    const { history } = await review([
      leg('gone', { status: 'cancelled', needsReview: true, flightNumber: 'SQ1' }),
      leg('late', { status: 'delayed', needsReview: true, flightNumber: 'SQ2' }),
    ]);
    expect(screen.getByText(/appears to say this flight was cancelled/)).toBeTruthy();
    click('Mark SQ1 SIN to NRT as reviewed');
    await waitFor(() => expect(history.markReviewed).toHaveBeenCalledWith('gone'));
    fireEvent.change(screen.getByLabelText('Status of SQ2 SIN to NRT'), {
      target: { value: 'confirmed' },
    });
    await waitFor(() => expect(history.setStatus).toHaveBeenCalledWith('late', 'confirmed'));
    await waitFor(() => expect(screen.queryByText(/appears to say/)).toBeNull());
    // A status set by hand can be handed back to the mail.
    fireEvent.change(screen.getByLabelText('Status of SQ2 SIN to NRT'), { target: { value: '' } });
    await waitFor(() => expect(history.setStatus).toHaveBeenLastCalledWith('late', null));
  });

  it('debounces search', async () => {
    await review([leg('a'), leg('b', { arrivalAirport: 'LHR', flightNumber: 'BA12' })]);
    vi.useFakeTimers();
    type('Search flights', 'london');
    act(() => vi.advanceTimersByTime(100));
    expect(rows()).toHaveLength(2);
    act(() => vi.advanceTimersByTime(150));
    expect(rows().map((r) => r.dataset.legId)).toEqual(['b']);
  });
});

describe('editing', () => {
  it('saves typed values with Enter, keeping the text and the untouched source time', async () => {
    const { history } = await review([leg('a')]);
    click('Edit SQ638 SIN to NRT');
    type('Flight number', 'sq 012');
    type('Departure time', '2:35 pm');
    fireEvent.submit(screen.getByRole('form', { name: 'Edit flight' }));
    await waitFor(() => expect(history.updateLeg).toHaveBeenCalled());
    const draft = history.updateLeg.mock.calls[0]?.[1];
    expect(draft?.flightNumber).toBe('SQ012');
    expect(draft?.departureTime).toMatchObject({
      originalText: '2026-03-10 2:35 pm',
      localTime: '14:35',
      utc: null,
    });
    expect(draft?.arrivalTime?.originalText).toBe('2026-03-10 at 17:00');
    expect(screen.getByText('SQ012')).toBeTruthy();
  });

  it('cancels with Escape without saving', async () => {
    const { history } = await review([leg('a')]);
    click('Edit SQ638 SIN to NRT');
    type('Flight number', 'BA1');
    fireEvent.keyDown(field('Flight number'), { key: 'Escape' });
    expect(screen.queryByRole('form', { name: 'Edit flight' })).toBeNull();
    expect(history.updateLeg).not.toHaveBeenCalled();
  });

  it('keeps an unsaved edit across steps', async () => {
    await review([leg('a')]);
    click('Edit SQ638 SIN to NRT');
    type('Flight number', 'BA9');
    goTo('Customize');
    goTo('Review');
    expect(field('Flight number').value).toBe('BA9');
  });

  it('rejects unreadable input instead of guessing', async () => {
    const { history } = await review([leg('a')]);
    click('Edit SQ638 SIN to NRT');
    type('To airport', 'Tokyo');
    type('Arrival date', '31/12/2026');
    click('Save flight');
    expect(screen.getAllByRole('alert')).toHaveLength(2);
    expect(history.updateLeg).not.toHaveBeenCalled();
  });

  it('adds a partial flight and undoes it', async () => {
    const { history } = await review([]);
    click('Add flight');
    type('From airport', 'sin');
    click('Save flight');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Undo add flight' })));
    expect(history.addLeg.mock.calls[0]?.[0]).toMatchObject({
      flightNumber: null,
      departureAirport: 'SIN',
      departureTime: null,
    });
    click('Undo add flight');
    await waitFor(() => expect(history.deleteLeg).toHaveBeenCalledWith('new-1'));
    expect(rows()).toHaveLength(0);
  });

  it('deletes and undoes instantly, with Ctrl+Z left alone inside inputs', async () => {
    const { history } = await review([leg('a')]);
    click('Delete SQ638 SIN to NRT');
    expect(rows()).toHaveLength(0);
    expect(ctrlZ(field('Search flights'))).toBe(true);
    expect(rows()).toHaveLength(0);
    expect(ctrlZ()).toBe(false);
    expect(rows()).toHaveLength(1);
    await waitFor(() => expect(history.restoreLeg).toHaveBeenCalledWith('a'));
    await waitFor(() => expect(screen.queryByText(/Saving/)).toBeNull());
    expect(rows()).toHaveLength(1);
  });

  it('undoes an edit', async () => {
    const { history } = await review([leg('a')]);
    click('Edit SQ638 SIN to NRT');
    type('Flight number', 'BA12');
    click('Save flight');
    click('Undo edit flight');
    await waitFor(() => expect(history.updateLeg).toHaveBeenCalledTimes(2));
    expect(screen.getByText('SQ638')).toBeTruthy();
  });

  it('rolls back a failed delete and reopens a failed edit with the typed text', async () => {
    const { history } = await review([leg('a')]);
    history.deleteLeg.mockRejectedValueOnce(new Error('down'));
    click('Delete SQ638 SIN to NRT');
    await waitFor(() => expect(rows()).toHaveLength(1));
    expect(screen.getByText('Change reverted')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Undo' }) as HTMLButtonElement).disabled).toBe(true);

    history.updateLeg.mockRejectedValueOnce(new Error('down'));
    click('Edit SQ638 SIN to NRT');
    type('Flight number', 'BA12');
    click('Save flight');
    await screen.findByRole('form', { name: 'Edit flight' });
    expect(field('Flight number').value).toBe('BA12');
  });
});
