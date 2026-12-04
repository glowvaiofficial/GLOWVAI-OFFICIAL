/** Placeholder while a screen loads. Announced once as "Loading", not read line by line. `rows` draws list rows. */
export function Skeleton({ lines = 3, rows = 0 }: { lines?: number; rows?: number }) {
  if (rows > 0) {
    return (
      <div role="status" aria-busy="true" className="flex flex-col gap-3">
        <span className="sr-only">Loading</span>
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} aria-hidden="true" className="gp-card flex items-center gap-3 p-4">
            <span className="vw-shimmer h-11 w-11 shrink-0 rounded-[12px]" />
            <span className="flex min-w-0 flex-1 flex-col gap-2">
              <span className="vw-shimmer h-3.5 rounded-full" style={{ width: `${70 - ((i * 13) % 25)}%` }} />
              <span className="vw-shimmer h-3 rounded-full" style={{ width: `${45 - ((i * 7) % 15)}%` }} />
            </span>
          </div>
        ))}
      </div>
    );
  }
  return (
    <div role="status" aria-busy="true" className="gp-card space-y-3 p-5">
      <span className="sr-only">Loading</span>
      {Array.from({ length: lines }).map((_, i) => (
        <div key={i} aria-hidden="true" className="vw-shimmer h-4 rounded-full" style={{ width: `${92 - ((i * 17) % 40)}%` }} />
      ))}
    </div>
  );
}
