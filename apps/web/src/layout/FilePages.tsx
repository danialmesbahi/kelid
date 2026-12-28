import { Icon } from '@kelid/ui';
import { toFaDigits, filesPerPage, fileRangeLabel, filePageItems } from '@kelid/core';

type Props = { page: number; count: number; onChange: (page: number) => void };

export function FilePages({ page, count, onChange }: Props) {
  const pages = Math.ceil(count / filesPerPage);
  if (pages <= 1) return null;
  return (
    <nav className="fl-pages" aria-label="صفحه‌بندی فایل‌ها">
      <span className="sm mute" role="status">{fileRangeLabel(page, count)}</span>
      <div className="fl-page-controls">
        <button type="button" className="fl-page-step" aria-label="صفحه قبلی" disabled={page === 1} onClick={() => onChange(page - 1)}>
          <Icon name="back" />
          <span>قبلی</span>
        </button>
        <div className="fl-page-numbers num">
          {filePageItems(page, pages).map((n, index) => n === null ? (
            <span key={`gap-${index}`} className="fl-page-gap" aria-hidden="true">…</span>
          ) : (
            <button
              type="button"
              key={n}
              aria-label={'صفحه ' + toFaDigits(n)}
              aria-current={n === page ? 'page' : undefined}
              onClick={() => onChange(n)}
            >
              {toFaDigits(n)}
            </button>
          ))}
        </div>
        <button type="button" className="fl-page-step" aria-label="صفحه بعدی" disabled={page === pages} onClick={() => onChange(page + 1)}>
          <span>بعدی</span>
          <Icon name="fwd" />
        </button>
      </div>
    </nav>
  );
}
