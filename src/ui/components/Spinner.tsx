import { PlaneTakeoff } from 'lucide-react';
import { useEffect, useState } from 'react';
import { TRAVEL_FACTS } from './facts';

const FACT_MS = 4000;

/** Loading indicator with travel facts in a fixed rotation. */
export function Spinner({ label }: { label: string }) {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setIndex((i) => (i + 1) % TRAVEL_FACTS.length), FACT_MS);
    return () => clearInterval(timer);
  }, []);
  return (
    <div className="flex flex-col items-center gap-3 p-6 text-center">
      <div className="relative h-14 w-14" aria-hidden="true">
        <div className="absolute inset-0 animate-spin rounded-full border-2 border-line border-t-accent" />
        <PlaneTakeoff className="absolute inset-0 m-auto text-accent" size={22} />
      </div>
      <p role="status" className="m-0 font-semibold">
        {label}
      </p>
      <p className="m-0 max-w-sm text-sm text-muted">{TRAVEL_FACTS[index]}</p>
    </div>
  );
}
