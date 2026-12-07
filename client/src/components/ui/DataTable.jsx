import EmptyState from "./EmptyState.jsx";
import LoadingSkeleton from "./LoadingSkeleton.jsx";
import ErrorState from "./ErrorState.jsx";
import Pagination from "./Pagination.jsx";

// Reusable table: columns = [{ key, header, render?(row), className? }].
// Scrolls horizontally inside its own container, so the page never overflows on phones.
export default function DataTable({
  columns, rows, loading, error, onRetry, emptyTitle = "Nothing here yet", emptyDescription,
  pagination, onPage, rowKey = "_id",
}) {
  if (loading) return <LoadingSkeleton rows={5} className="p-4" />;
  if (error) return <ErrorState message={error} onRetry={onRetry} />;
  if (!rows || rows.length === 0) return <EmptyState title={emptyTitle} description={emptyDescription} />;

  return (
    <div>
      <div className="table-scroll">
        <table className="table table-zebra">
          <thead>
            <tr>
              {columns.map((c) => (
                <th key={c.key} className={c.className}>{c.header}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row[rowKey] ?? row.id}>
                {columns.map((c) => (
                  <td key={c.key} className={c.className}>{c.render ? c.render(row) : row[c.key]}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pagination pagination={pagination} onPage={onPage} />
    </div>
  );
}
