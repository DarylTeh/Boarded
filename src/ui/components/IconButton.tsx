import type { ButtonHTMLAttributes, ReactNode } from 'react';

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  tip?: string;
  side?: 'top' | 'bottom' | 'left';
  children: ReactNode;
}

/** Icon-only control: named, tooltipped, focus-ringed and 44px square. */
export function IconButton({ label, tip = label, side = 'top', children, ...rest }: Props) {
  return (
    <button
      type="button"
      {...rest}
      aria-label={label}
      data-tip={tip}
      data-side={side}
      className={`icon-btn ${rest.className ?? ''}`}
    >
      <span aria-hidden="true" className="contents">
        {children}
      </span>
    </button>
  );
}
