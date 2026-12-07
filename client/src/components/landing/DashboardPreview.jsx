import { FiUsers, FiCalendar, FiAward, FiBell } from "react-icons/fi";

// Decorative illustration only (no real data): a stylised dashboard built
// from plain divs so it needs no image assets.
const BARS = [40, 65, 50, 80, 60, 90, 75];
const TILES = [
  { icon: FiUsers, label: "Students", color: "bg-primary/15 text-primary" },
  { icon: FiCalendar, label: "Attendance", color: "bg-success/15 text-success" },
  { icon: FiAward, label: "Grades", color: "bg-warning/20 text-warning" },
  { icon: FiBell, label: "Alerts", color: "bg-secondary/15 text-secondary" },
];

export default function DashboardPreview() {
  return (
    <div
      className="rounded-2xl border border-base-300 bg-base-100 p-4 shadow-2xl sm:p-6"
      role="img"
      aria-label="Illustration of a school dashboard"
    >
      <div className="mb-4 flex items-center gap-1.5">
        <span className="h-3 w-3 rounded-full bg-error/70" />
        <span className="h-3 w-3 rounded-full bg-warning/70" />
        <span className="h-3 w-3 rounded-full bg-success/70" />
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {TILES.map(({ icon: Icon, label, color }) => (
          <div key={label} className="rounded-xl bg-base-200 p-3">
            <span className={`mb-2 flex h-8 w-8 items-center justify-center rounded-lg ${color}`}>
              <Icon />
            </span>
            <p className="text-xs font-medium opacity-70">{label}</p>
            <div className="mt-2 h-2 w-3/4 rounded bg-base-300" />
          </div>
        ))}
      </div>

      <div className="mt-4 rounded-xl bg-base-200 p-4">
        <div className="mb-3 h-2.5 w-1/3 rounded bg-base-300" />
        <div className="flex h-32 items-end gap-2">
          {BARS.map((h, i) => (
            <div key={i} className="flex-1 rounded-t bg-primary/70" style={{ height: `${h}%` }} />
          ))}
        </div>
      </div>

      <div className="mt-4 space-y-2">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex items-center gap-3 rounded-lg bg-base-200 p-2.5">
            <span className="h-7 w-7 rounded-full bg-primary/20" />
            <div className="flex-1 space-y-1.5">
              <div className="h-2 w-2/3 rounded bg-base-300" />
              <div className="h-2 w-1/3 rounded bg-base-300/70" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
