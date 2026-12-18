import Icon from './Icon';

export default function Pagination({ page, pages, total, pageSize, onPageChange }) {
  if (!total) return null;
  const start = (page - 1) * pageSize + 1;
  const end = Math.min(page * pageSize, total);

  const numbers = [];
  const from = Math.max(1, Math.min(page - 1, pages - 2));
  const to = Math.min(pages, Math.max(page + 1, 3));
  for (let value = from; value <= to; value += 1) numbers.push(value);

  return (
    <div className="pagination">
      <p className="pagination-summary">
        Showing {start}–{end} of {total}
      </p>
      <div className="pagination-controls">
        <button
          type="button"
          className="page-button"
          onClick={() => onPageChange(page - 1)}
          disabled={page <= 1}
          aria-label="Previous page"
        >
          <Icon name="chevronLeft" size={16} />
        </button>
        {from > 1 ? <span className="page-ellipsis">…</span> : null}
        {numbers.map((number) => (
          <button
            key={number}
            type="button"
            className={`page-button ${number === page ? 'active' : ''}`}
            onClick={() => onPageChange(number)}
            aria-current={number === page ? 'page' : undefined}
          >
            {number}
          </button>
        ))}
        {to < pages ? <span className="page-ellipsis">…</span> : null}
        <button
          type="button"
          className="page-button"
          onClick={() => onPageChange(page + 1)}
          disabled={page >= pages}
          aria-label="Next page"
        >
          <Icon name="chevronRight" size={16} />
        </button>
      </div>
    </div>
  );
}
