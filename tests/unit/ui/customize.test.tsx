// @vitest-environment jsdom
import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { goTo, leg, previewInput, setup, time, useFakeLayout } from './fakes';

useFakeLayout();

const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const legs = [
  leg('jan', { departureTime: time('2026-01-05') }),
  leg('jun', { departureTime: time('2026-06-05'), arrivalAirport: 'LHR' }),
  leg('x', { departureTime: time('2026-07-05'), status: 'cancelled' }),
];

async function customize() {
  setup({ legs });
  goTo('Customize');
  await screen.findByText('2 of 2 trips selected');
}
const ids = () => previewInput().legs.map((l) => l.legId);

describe('customize', () => {
  it('toggles trips, selects all and deselects all, updating preview and distance', async () => {
    await customize();
    expect(ids()).toEqual(['jan', 'jun']);
    const km = Math.round(previewInput().totalDistanceKm).toLocaleString('en-US');
    expect(screen.getByText(new RegExp(`about ${km} km`))).toBeTruthy();

    fireEvent.click(screen.getByLabelText('Include trip SIN to NRT, 2026-01-05'));
    expect(screen.getByText('1 of 2 trips selected')).toBeTruthy();
    expect(ids()).toEqual(['jun']);

    click('Deselect all');
    expect(screen.getByText('0 of 2 trips selected')).toBeTruthy();
    expect(screen.queryByTestId('preview')).toBeNull();
    click('Select all');
    expect(ids()).toEqual(['jan', 'jun']);
  });

  it('filters by date range', async () => {
    await customize();
    fireEvent.change(screen.getByLabelText('From date'), { target: { value: '2026-05-01' } });
    expect(screen.getByText('1 of 1 trips selected')).toBeTruthy();
    expect(ids()).toEqual(['jun']);
  });

  it('fills an open date end from the flown history, not a placeholder', async () => {
    await customize();
    const set = (label: string, value: string) =>
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    const range = () => previewInput().config.dateRange;
    set('From date', '2026-05-01');
    // July's flight was cancelled, so June is the last date flown.
    expect(range()).toEqual({ from: '2026-05-01', to: '2026-06-05' });
    set('From date', '');
    set('To date', '2026-05-01');
    expect(range()).toEqual({ from: '2026-01-05', to: '2026-05-01' });
  });

  it('disables trips with nothing flown and counts only flown flights', async () => {
    const trip = { tripId: 'mixed' };
    setup({
      legs: [
        leg('ok', trip),
        leg('dropped', { ...trip, status: 'superseded' }),
        leg('gone', { status: 'cancelled', departureTime: time('2026-07-05') }),
      ],
    });
    goTo('Customize');
    await screen.findByText('1 of 1 trips selected');
    const gone = screen.getByLabelText('Include trip SIN to NRT, 2026-07-05') as HTMLInputElement;
    expect([gone.disabled, gone.checked]).toEqual([true, false]);
    expect(screen.getByText(/Cancelled or replaced, not in the video/)).toBeTruthy();
    expect(screen.getByText(/2026-03-10 · 1 flight$/)).toBeTruthy();
    click('Select all');
    expect(previewInput().config.selectedTripIds).toEqual(['mixed']);
  });

  it('passes duration and frame rate to the preview', async () => {
    await customize();
    fireEvent.click(screen.getByLabelText('60 s'));
    fireEvent.click(screen.getByLabelText('60 fps'));
    expect(previewInput().config).toMatchObject({ durationSeconds: 60, fps: 60 });
  });
});
