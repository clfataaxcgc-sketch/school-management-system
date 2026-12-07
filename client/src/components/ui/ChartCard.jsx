// Consistent card around every chart: title, optional subtitle/action, fixed-height body.
export default function ChartCard({ title, subtitle, action, height = "h-64", children }) {
  return (
    <section className="card bg-base-100 shadow">
      <div className="card-body p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="font-semibold">{title}</h2>
            {subtitle && <p className="text-xs opacity-60">{subtitle}</p>}
          </div>
          {action}
        </div>
        <div className={`${height} w-full min-w-0`}>{children}</div>
      </div>
    </section>
  );
}
