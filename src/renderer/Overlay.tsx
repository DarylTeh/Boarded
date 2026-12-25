import { useMemo, type CSSProperties } from 'react';
import { useCurrentFrame } from 'remotion';
import type { RendererInput } from '../shared/contracts';
import { flagClass } from './assets';
import type { Rect } from './badges';
import { routeColor } from './geometry';
import { badgesAt, headerRect, journeyCities, pillRect, type Badge } from './layout';
import { activeLegIndex, formatKm, kmAt, type Timeline } from './timeline';

const FONT = '"Segoe UI", system-ui, -apple-system, Roboto, sans-serif';

/** Darkens the header and footer bands so text stays readable over a close-up globe. */
const SCRIM =
  'linear-gradient(to bottom, rgba(5,11,24,0.88) 0%, rgba(5,11,24,0.6) 16%, transparent 26%,' +
  ' transparent 74%, rgba(5,11,24,0.55) 100%)';

const frosted: CSSProperties = {
  background: 'rgba(10, 20, 38, 0.62)',
  border: '1.5px solid rgba(244, 247, 252, 0.18)',
  backdropFilter: 'blur(14px)',
  boxShadow: '0 10px 30px rgba(0, 0, 0, 0.35)',
  boxSizing: 'border-box',
};

const box = ({ x, y, width, height }: Rect): CSSProperties => ({
  position: 'absolute',
  left: x,
  top: y,
  width,
  height,
});

const oneLine: CSSProperties = {
  whiteSpace: 'nowrap',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
};

function CityBadge({ badge }: { badge: Badge }) {
  const { city } = badge;
  return (
    <div
      style={{
        ...box(badge),
        ...frosted,
        borderRadius: 20,
        opacity: badge.opacity,
        display: 'flex',
        alignItems: 'center',
        gap: 14,
        padding: '0 16px',
      }}
    >
      <span
        className={flagClass(city.countryCode)}
        style={{ width: 44, height: 33, borderRadius: 5, flexShrink: 0, backgroundSize: 'cover' }}
      />
      <div style={{ minWidth: 0, lineHeight: 1.1 }}>
        <div style={{ fontSize: 32, fontWeight: 700, letterSpacing: 1 }}>{city.iata}</div>
        <div style={{ ...oneLine, fontSize: 22, color: '#8A9AB3' }}>{city.city}</div>
      </div>
    </div>
  );
}

function Leaders({ badges }: { badges: Badge[] }) {
  return (
    <svg width="100%" height="100%" style={{ position: 'absolute' }}>
      {badges.map((b) => (
        <line
          key={b.id}
          x1={b.anchorX}
          y1={b.anchorY}
          x2={Math.min(b.x + b.width, Math.max(b.x, b.anchorX))}
          y2={Math.min(b.y + b.height, Math.max(b.y, b.anchorY))}
          stroke="#F4F7FC"
          strokeWidth={2}
          opacity={0.55 * b.opacity}
        />
      ))}
    </svg>
  );
}

function Header({ input, timeline }: { input: RendererInput; timeline: Timeline }) {
  const frame = useCurrentFrame();
  const index = activeLegIndex(timeline, frame);
  const leg = input.legs[index];
  const { dateRange } = input.config;
  const done = frame >= timeline.journeyEnd;
  const count = `${input.legs.length} ${input.legs.length === 1 ? 'FLIGHT' : 'FLIGHTS'}`;
  return (
    <div
      style={{
        ...box(headerRect(input.config)),
        textAlign: 'center',
        textShadow: '0 2px 14px #050B18',
      }}
    >
      <div style={{ fontSize: 28, fontWeight: 700, letterSpacing: 12, color: '#38D9F5' }}>
        BOARDED
      </div>
      <div style={{ fontSize: 62, fontWeight: 800, letterSpacing: 1, lineHeight: 1.2 }}>
        Travel Wrapped
      </div>
      <div style={{ fontSize: 30, fontWeight: 600, color: '#8A9AB3' }}>
        {!leg ? (
          'No flights to show yet'
        ) : done ? (
          [count, dateRange ? `${dateRange.from} to ${dateRange.to}` : null]
            .filter(Boolean)
            .join('  ·  ')
        ) : (
          <span>
            <span style={{ color: routeColor(index) }}>●</span> {leg.from.iata} → {leg.to.iata}
            {'  ·  '}
            {index + 1} of {input.legs.length}
          </span>
        )}
      </div>
    </div>
  );
}

export function Overlay({ input, timeline }: { input: RendererInput; timeline: Timeline }) {
  const frame = useCurrentFrame();
  const cities = useMemo(() => journeyCities(input, timeline), [input, timeline]);
  const badges = badgesAt({ input, timeline, cities }, frame);
  const pill = pillRect(input.config);
  return (
    <div style={{ position: 'absolute', inset: 0, color: '#F4F7FC', fontFamily: FONT }}>
      <div style={{ position: 'absolute', inset: 0, background: SCRIM }} />
      <Leaders badges={badges} />
      {badges.map((badge) => (
        <CityBadge key={badge.id} badge={badge} />
      ))}
      <Header input={input} timeline={timeline} />
      <div style={{ ...box(pill), display: 'flex', justifyContent: 'center' }}>
        <div
          style={{
            ...frosted,
            height: pill.height,
            borderRadius: pill.height / 2,
            padding: '0 40px',
            display: 'flex',
            alignItems: 'center',
            gap: 20,
            whiteSpace: 'nowrap',
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          <span style={{ fontSize: 26, fontWeight: 600, letterSpacing: 3, color: '#8A9AB3' }}>
            TOTAL DISTANCE
          </span>
          <span style={{ fontSize: 52, fontWeight: 800, color: '#38D9F5' }}>
            {formatKm(kmAt(timeline, input.totalDistanceKm, frame))}
          </span>
        </div>
      </div>
    </div>
  );
}
