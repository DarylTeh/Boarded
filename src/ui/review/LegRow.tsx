import { Check, Pencil, Plane, Trash2, TriangleAlert } from 'lucide-react';
import { memo } from 'react';
import type {
  AirportDirectory,
  FlightField,
  FlightLeg,
  FlightStatus,
  FlightTime,
  UserStatus,
} from '../../shared/contracts';
import { isActiveLeg } from '../../shared/utils/renderer-input';
import { Flag } from '../components/Flag';
import { IconButton } from '../components/IconButton';
import { PENDING_PREFIX } from '../state/useHistory';

const STATUS: Record<FlightStatus, { label: string; color: string }> = {
  confirmed: { label: 'Confirmed', color: 'text-muted' },
  delayed: { label: 'Delayed', color: 'text-orange' },
  changed: { label: 'Changed', color: 'text-accent' },
  cancelled: { label: 'Cancelled', color: 'text-danger' },
  superseded: { label: 'Superseded', color: 'text-muted' },
};
const FIELD_LABEL: Record<FlightField, string> = {
  flightNumber: 'flight number',
  departureAirport: 'departure airport',
  departureTime: 'departure time',
  arrivalAirport: 'arrival airport',
  arrivalTime: 'arrival time',
};

function warnings(leg: FlightLeg, airports: AirportDirectory): string[] {
  const list: string[] = [];
  if (leg.missingFields.length)
    list.push(`Missing ${leg.missingFields.map((f) => FIELD_LABEL[f]).join(', ')}`);
  for (const code of [leg.departureAirport, leg.arrivalAirport])
    if (code && !airports.find(code)) list.push(`Unknown airport ${code}, left out of the video`);
  if (leg.ambiguousWithLegIds.length) list.push('Possible duplicate of another flight');
  if (leg.needsReview && !list.length)
    list.push(
      leg.status === 'confirmed'
        ? 'An email may report a change or a conflict. Please check this flight'
        : `An email appears to say this flight was ${STATUS[leg.status].label.toLowerCase()}. ` +
            'Tick to confirm, or correct the status',
    );
  return list;
}

const clock = (time: FlightTime | null) =>
  time ? [time.localDate, time.localTime].filter(Boolean).join(' ') || time.originalText : '—';

function Stop({ code, time, airports, end }: StopProps) {
  const airport = code ? airports.find(code) : null;
  return (
    <div className={`min-w-0 ${end ? 'text-right' : ''}`}>
      <div className={`flex items-center gap-2 ${end ? 'justify-end' : ''}`}>
        <Flag airport={airport} />
        <span className="font-mono text-xl font-bold tracking-wide">{code ?? '???'}</span>
      </div>
      <div className="truncate text-xs text-muted">{airport?.city ?? 'Unknown'}</div>
      <div className="font-mono text-xs">{clock(time)}</div>
    </div>
  );
}
interface StopProps {
  code: string | null;
  time: FlightTime | null;
  airports: AirportDirectory;
  end?: boolean;
}

interface Props {
  leg: FlightLeg;
  airports: AirportDirectory;
  onEdit: (leg: FlightLeg) => void;
  onDelete: (leg: FlightLeg) => void;
  onReviewed: (leg: FlightLeg) => void;
  onStatus: (leg: FlightLeg, status: UserStatus | null) => void;
}

const CHOICES: UserStatus[] = ['confirmed', 'delayed', 'changed', 'cancelled'];

export const LegRow = memo(function LegRow({
  leg,
  airports,
  onEdit,
  onDelete,
  onReviewed,
  onStatus,
}: Props) {
  const status = STATUS[leg.status];
  const notes = warnings(leg, airports);
  const saving = leg.id.startsWith(PENDING_PREFIX);
  // Missing fields and unknown airports are fixed by editing, not by marking the flight reviewed.
  const reviewable =
    leg.needsReview &&
    !leg.missingFields.length &&
    [leg.departureAirport, leg.arrivalAirport].every((code) => code && airports.find(code));
  const name = `${leg.flightNumber ?? 'flight without number'} ${leg.departureAirport ?? '???'} to ${
    leg.arrivalAirport ?? '???'
  }`;
  return (
    <article
      data-testid="flight-row"
      data-leg-id={leg.id}
      aria-label={name}
      className={`card flex flex-wrap items-center gap-x-4 gap-y-2 py-3 pr-2 pl-4 ${
        leg.needsReview ? 'border-warning/60' : ''
      } ${isActiveLeg(leg) ? '' : 'border-dashed'}`}
    >
      <div className="flex w-full items-center gap-2 sm:w-32 sm:flex-col sm:items-start sm:gap-1">
        <span className="font-mono font-semibold text-accent">
          {leg.flightNumber ?? 'No number'}
        </span>
        <select
          aria-label={`Status of ${name}`}
          className={`badge cursor-pointer bg-transparent max-lg:min-h-10 max-lg:px-3 ${status.color}`}
          value={leg.status}
          disabled={saving}
          onChange={(e) => onStatus(leg, e.target.value ? (e.target.value as UserStatus) : null)}
        >
          {leg.status === 'superseded' && (
            <option value="superseded" disabled>
              Superseded
            </option>
          )}
          {CHOICES.map((s) => (
            <option key={s} value={s}>
              {STATUS[s].label}
            </option>
          ))}
          {leg.userStatus && <option value="">Use the email's status</option>}
        </select>
      </div>
      <div
        className={`grid min-w-0 flex-1 basis-56 grid-cols-[1fr_auto_1fr] items-center gap-3 ${
          isActiveLeg(leg) ? '' : 'line-through opacity-60'
        }`}
      >
        <Stop code={leg.departureAirport} time={leg.departureTime} airports={airports} />
        <div className="flex items-center gap-1 text-muted" aria-hidden="true">
          <span className="w-4 border-t border-dashed border-muted sm:w-10" />
          <Plane size={16} className="rotate-45 text-accent" />
          <span className="w-4 border-t border-dashed border-muted sm:w-10" />
        </div>
        <Stop code={leg.arrivalAirport} time={leg.arrivalTime} airports={airports} end />
      </div>
      <div className="ml-auto flex">
        {reviewable && (
          <IconButton
            label={`Mark ${name} as reviewed`}
            tip="Reviewed"
            side="left"
            disabled={saving}
            onClick={() => onReviewed(leg)}
          >
            <Check size={18} />
          </IconButton>
        )}
        <IconButton
          label={`Edit ${name}`}
          tip="Edit"
          side="left"
          disabled={saving}
          data-edit-leg={leg.id}
          onClick={() => onEdit(leg)}
        >
          <Pencil size={18} />
        </IconButton>
        <IconButton
          label={`Delete ${name}`}
          tip="Delete"
          side="left"
          disabled={saving}
          onClick={() => onDelete(leg)}
        >
          <Trash2 size={18} />
        </IconButton>
      </div>
      {notes.length > 0 && (
        <p className="m-0 flex w-full items-start gap-2 text-xs text-warning">
          <TriangleAlert size={14} className="flex-none" aria-hidden="true" />
          <span>Needs review: {notes.join('. ')}.</span>
        </p>
      )}
    </article>
  );
});
