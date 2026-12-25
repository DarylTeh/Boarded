import type { ComponentType } from 'react';
import type { RendererInput } from '../../shared/contracts';

interface Props {
  input: RendererInput;
  PreviewComponent: ComponentType<{ input: RendererInput }>;
}

export function PreviewPanel({ input, PreviewComponent }: Props) {
  return (
    <section aria-label="Video preview" className="mx-auto w-full max-w-80 lg:sticky lg:top-32">
      <div className="card relative aspect-[9/16] overflow-hidden bg-night">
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
