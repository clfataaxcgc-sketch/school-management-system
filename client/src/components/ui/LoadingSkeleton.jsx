// Placeholder blocks shown while data loads (avoids layout jumps).
export function SkeletonLine({ className = "h-4 w-full" }) {
  return <div className={`animate-pulse rounded bg-base-300 ${className}`} />;
}

export default function LoadingSkeleton({ rows = 3, className = "" }) {
  return (
    <div className={`space-y-3 ${className}`} aria-busy="true" aria-live="polite">
      {Array.from({ length: rows }, (_, i) => (
        <SkeletonLine key={i} className={`h-4 ${i % 3 === 2 ? "w-2/3" : "w-full"}`} />
      ))}
    </div>
  );
}

export function SkeletonCard() {
  return (
    <div className="card bg-base-100 shadow">
      <div className="card-body gap-3 p-4">
        <SkeletonLine className="h-3 w-1/3" />
        <SkeletonLine className="h-7 w-1/2" />
      </div>
    </div>
  );
}
