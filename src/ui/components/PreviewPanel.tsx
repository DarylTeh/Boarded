import type { ComponentType } from 'react';
import type { RendererInput } from '../../shared/contracts';

interface Props {
  input: RendererInput;
  PreviewComponent: ComponentType<{ input: RendererInput }>;
}

export function PreviewPanel({ input, PreviewComponent }: Props) {
  return (
    <section
      aria-label="Video preview"
      className="mx-auto flex w-full max-w-80 justify-center md:sticky md:top-24"
    >
      <div className="card relative aspect-[9/16] h-[min(35.5rem,calc(100dvh-8rem))] max-w-full overflow-hidden bg-ink">
        {input.legs.length ? (
          <PreviewComponent input={input} />
        ) : (
          <p className="m-0 flex h-full items-center justify-center p-6 text-center text-muted">
            Select a trip with known airports to see the preview.
          </p>
        )}
      </div>
    </section>
  );
}
