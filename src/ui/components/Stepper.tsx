import { Check, Clapperboard, ListChecks, Mail, SlidersHorizontal } from 'lucide-react';

export const STEPS = [
  { id: 'connect', label: 'Connect', Icon: Mail },
  { id: 'review', label: 'Review', Icon: ListChecks },
  { id: 'customize', label: 'Customize', Icon: SlidersHorizontal },
  { id: 'export', label: 'Export', Icon: Clapperboard },
] as const;
export type StepId = (typeof STEPS)[number]['id'];

export function Stepper({ current, onSelect }: { current: StepId; onSelect: (s: StepId) => void }) {
  const index = STEPS.findIndex((s) => s.id === current);
  return (
    <nav aria-label="Progress">
      <ol className="m-0 grid list-none grid-cols-4 gap-1 p-0 sm:gap-2">
        {STEPS.map(({ id, label, Icon }, i) => (
          <li key={id}>
            <button
              type="button"
              aria-current={id === current ? 'step' : undefined}
              onClick={() => onSelect(id)}
              className={`flex min-h-11 w-full flex-col items-center justify-center gap-1 rounded-xl border-0 bg-transparent px-1 py-1 text-xs font-semibold sm:flex-row sm:gap-2 sm:text-sm ${
                id === current ? 'text-ink' : 'text-muted hover:text-ink'
              }`}
            >
              {i < index ? (
                <Check size={16} className="text-green" aria-hidden="true" />
              ) : (
                <Icon size={16} className={i === index ? 'text-cyan' : ''} aria-hidden="true" />
              )}
              {label}
            </button>
            <div
              aria-hidden="true"
              className={`h-1 rounded-full ${i <= index ? 'bg-linear-to-r from-cyan to-violet' : 'bg-line'}`}
            />
          </li>
        ))}
      </ol>
    </nav>
  );
}
