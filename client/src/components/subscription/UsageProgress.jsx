// "Students 75 / 100" with a progress bar. limit === null means unlimited.
// Turns yellow at 80% and red at 100%.
export default function UsageProgress({ label, used, limit }) {
  const unlimited = limit === null || limit === undefined;
  const percent = unlimited ? 0 : Math.min(100, Math.round((used / limit) * 100));
  const color = percent >= 100 ? "progress-error" : percent >= 80 ? "progress-warning" : "progress-primary";

  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between text-sm">
        <span className="font-medium">{label}</span>
        <span className="tabular-nums opacity-80">
          {used} / {unlimited ? "Unlimited" : limit}
        </span>
      </div>
      <progress
        className={`progress w-full ${unlimited ? "progress-success" : color}`}
        value={unlimited ? 100 : percent}
        max="100"
        aria-label={`${label} usage`}
      />
      {!unlimited && percent >= 100 && <p className="mt-1 text-xs text-error">Limit reached. Upgrade to add more.</p>}
      {!unlimited && percent >= 80 && percent < 100 && (
        <p className="mt-1 text-xs text-warning">You are close to your plan limit.</p>
      )}
    </div>
  );
}
