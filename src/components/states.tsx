import { RefreshCw, SearchX, WifiOff } from "lucide-react";
import { Button } from "./ui/button";
import { Skeleton } from "./ui/skeleton";

export const GRID = "grid grid-cols-[repeat(auto-fill,minmax(min(100%,14.5rem),1fr))] gap-3";

export function GridSkeleton() {
  return (
    <div className={GRID} role="status" aria-label="Loading tokens">
      {Array.from({ length: 8 }, (_, i) => (
        <Skeleton key={i} className="h-[15rem] rounded-2xl" />
      ))}
    </div>
  );
}

export function EmptyState({ title, body, action }: { title: string; body: string; action?: { label: string; onClick: () => void } }) {
  return (
    <div className="rounded-2xl border border-dashed border-neon/30 px-6 py-14 text-center">
      <SearchX aria-hidden className="mx-auto h-10 w-10 text-neon" />
      <h3 className="mt-3 text-lg font-semibold">{title}</h3>
      <p className="mx-auto mt-1 max-w-sm text-sm text-muted">{body}</p>
      {action && (
        <Button variant="outline" className="mt-5" onClick={action.onClick}>
          {action.label}
        </Button>
      )}
    </div>
  );
}

export function ErrorState({ message, onRetry, onDemo }: { message: string; onRetry: () => void; onDemo?: () => void }) {
  return (
    <div role="alert" className="rounded-2xl border border-down/40 bg-down/5 px-6 py-12 text-center">
      <WifiOff aria-hidden className="mx-auto h-10 w-10 text-down" />
      <h3 className="mt-3 text-lg font-semibold">Couldn&apos;t load market data</h3>
      <p className="mx-auto mt-1 max-w-sm text-sm text-muted">{message}</p>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        <Button onClick={onRetry}>
          <RefreshCw className="h-4 w-4" /> Retry
        </Button>
        {onDemo && (
          <Button variant="outline" onClick={onDemo}>
            View demo data
          </Button>
        )}
      </div>
    </div>
  );
}
