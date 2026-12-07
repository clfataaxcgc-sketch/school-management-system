import { FiChevronLeft, FiChevronRight } from "react-icons/fi";

export default function Pagination({ pagination, onPage }) {
  if (!pagination || pagination.pages <= 1) return null;
  const { page, pages, total } = pagination;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 pt-3 text-sm">
      <span className="opacity-60">{total} total</span>
      <div className="join">
        <button className="btn btn-sm join-item" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page">
          <FiChevronLeft />
        </button>
        <span className="btn btn-sm join-item pointer-events-none">
          {page} / {pages}
        </span>
        <button className="btn btn-sm join-item" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Next page">
          <FiChevronRight />
        </button>
      </div>
    </div>
  );
}
