import type { Airport } from '../../shared/contracts';

export function Flag({ airport }: { airport: Airport | null }) {
  if (!airport) return null;
  return (
    <span
      className={`fi fi-${airport.flagId} flex-none rounded-sm`}
      role="img"
      aria-label={airport.country}
    />
  );
}
