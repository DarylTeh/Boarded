import { useMemo, type CSSProperties } from 'react';
import { Img, useCurrentFrame } from 'remotion';
import type { RendererInput, VideoTheme } from '../shared/contracts';
import { routeColorOf, withAlpha } from '../shared/utils/video-theme';
import { flagImage } from './assets';
import type { Rect } from './badges';
import { badgesAt, headerRect, journeyCities, pillRect, type Badge } from './layout';
import { activeLegIndex, formatKm, kmAt, type Timeline } from './timeline';

const FONT = '"Segoe UI", system-ui, -apple-system, Roboto, sans-serif';

const SERIF = '"Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif';

/** Everything the overlay draws is coloured from the theme, here and nowhere else. */
function overlayColors(theme: VideoTheme) {
  const paper = (alpha: number) => withAlpha(theme.background, alpha);
  return {
    text: theme.text,
    muted: withAlpha(theme.text, 0.62),
    accent: theme.accent,
    leader: theme.text,
    shadow: `0 1px 10px ${theme.background}`,
    /** Fades the header and footer bands so text stays readable over a close-up globe. */
    scrim:
      `linear-gradient(to bottom, ${paper(0.94)} 0%, ${paper(0.7)} 16%, transparent 26%,` +
      ` transparent 74%, ${paper(0.6)} 100%)`,
    card: {
      background: paper(0.9),
      border: `1.5px solid ${withAlpha(theme.text, 0.14)}`,
      backdropFilter: 'blur(14px)',
      boxShadow: `0 8px 24px ${withAlpha(theme.text, 0.08)}`,
      boxSizing: 'border-box',
    } satisfies CSSProperties,
  };
}
type Colors = ReturnType<typeof overlayColors>;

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

function Flag({ countryCode }: { countryCode: string }) {
  const style: CSSProperties = { width: 44, height: 33, borderRadius: 5, flexShrink: 0 };
  const image = flagImage(countryCode);
  return image ? <Img src={image} style={style} /> : <span style={style} />;
}

function CityBadge({ badge, colors }: { badge: Badge; colors: Colors }) {
  const { city } = badge;
  return (
    <div
      style={{
        ...box(badge),
        ...colors.card,
        borderRadius: 20,
        opacity: badge.opacity,
        display: 'flex',
        alignItems: 'center',
        gap: 14,
        padding: '0 16px',
      }}
    >
      <Flag countryCode={city.countryCode} />
      <div style={{ minWidth: 0, lineHeight: 1.1 }}>
        <div style={{ fontSize: 32, fontWeight: 600, letterSpacing: 1 }}>{city.iata}</div>
        <div style={{ ...oneLine, fontSize: 22, color: colors.muted }}>{city.city}</div>
      </div>
    </div>
  );
}

function Leaders({ badges, color }: { badges: Badge[]; color: string }) {
  return (
    <svg width="100%" height="100%" style={{ position: 'absolute' }}>
      {badges.map((b) => (
        <line
          key={b.id}
          x1={b.anchorX}
          y1={b.anchorY}
          x2={Math.min(b.x + b.width, Math.max(b.x, b.anchorX))}
          y2={Math.min(b.y + b.height, Math.max(b.y, b.anchorY))}
          stroke={color}
          strokeWidth={2}
          opacity={0.55 * b.opacity}
        />
      ))}
    </svg>
  );
}

interface HeaderProps {
  input: RendererInput;
  timeline: Timeline;
  colors: Colors;
}

function Header({ input, timeline, colors }: HeaderProps) {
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
        textShadow: colors.shadow,
      }}
    >
      <div style={{ fontSize: 26, fontWeight: 600, letterSpacing: 12, color: colors.accent }}>
        BOARDED
      </div>
      <div
        style={{
          fontFamily: SERIF,
          fontSize: 68,
          fontWeight: 500,
          letterSpacing: -0.5,
          lineHeight: 1.2,
        }}
      >
        Travel Wrapped
      </div>
      <div style={{ fontSize: 30, fontWeight: 500, color: colors.muted }}>
        {!leg ? (
          'No flights to show yet'
        ) : done ? (
          [count, dateRange ? `${dateRange.from} to ${dateRange.to}` : null]
            .filter(Boolean)
            .join('  ·  ')
        ) : (
          <span>
            <span style={{ color: routeColorOf(input.config.theme, index) }}>●</span>{' '}
            {leg.from.iata} → {leg.to.iata}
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
  const colors = useMemo(() => overlayColors(input.config.theme), [input.config.theme]);
  return (
    <div style={{ position: 'absolute', inset: 0, color: colors.text, fontFamily: FONT }}>
      <div style={{ position: 'absolute', inset: 0, background: colors.scrim }} />
      <Leaders badges={badges} color={colors.leader} />
      {badges.map((badge) => (
        <CityBadge key={badge.id} badge={badge} colors={colors} />
      ))}
      <Header input={input} timeline={timeline} colors={colors} />
      <div style={{ ...box(pill), display: 'flex', justifyContent: 'center' }}>
        <div
          style={{
            ...colors.card,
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
          <span style={{ fontSize: 24, fontWeight: 600, letterSpacing: 4, color: colors.muted }}>
            TOTAL DISTANCE
          </span>
          <span style={{ fontFamily: SERIF, fontSize: 54, fontWeight: 500, color: colors.accent }}>
            {formatKm(kmAt(timeline, input.totalDistanceKm, frame))}
          </span>
        </div>
      </div>
    </div>
  );
}
