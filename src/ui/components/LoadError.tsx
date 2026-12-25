import { TriangleAlert } from 'lucide-react';

export function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="card flex flex-wrap items-center gap-3 border-danger/50 p-4">
      <TriangleAlert size={20} className="text-danger" aria-hidden="true" />
      <p className="m-0 flex-1">{message}</p>
      <button type="button" className="btn" onClick={onRetry}>
        Try again
      </button>
    </div>
  );
}
