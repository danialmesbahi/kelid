import { useState } from 'react';
import { Cover, Icon, Plaque, Segmented } from '@kelid/ui';
import { dealLabel, floorLabel, kindLabel, formatArea, hasBedrooms, headlinePrice, listingTitle, secondaryPrice, toFaDigits, type Listing } from '@kelid/core';

export const statusLabel: Partial<Record<Listing['status'], string>> = { reserved: 'رزرو', negotiating: 'در مذاکره', closed: 'معامله شد' };

export type ListingView = 'list' | 'grid' | 'cards';

export function useListingView(key: 'kelid.files.view' | 'kelid.today.recentView') {
  const [view, setView] = useState<ListingView>(() => {
    try {
      const stored = localStorage.getItem(key);
      return stored === 'list' || stored === 'grid' ? stored : 'cards';
    }
    catch { return 'cards'; }
  });
  function changeView(next: ListingView) {
    setView(next);
    try { localStorage.setItem(key, next); } catch { /* private browsing */ }
  }
  return { view, changeView };
}

export function ListingViewSwitch({ value, onChange, compact, label = 'نوع نمایش' }: {
  value: ListingView; onChange: (next: ListingView) => void; compact: boolean; label?: string;
}) {
  return (
    <Segmented<ListingView>
      className="listing-views"
      label={label}
      value={value}
      onChange={onChange}
      options={[
        { value: 'list', label: <><Icon name="list" size="s" />{compact ? <span className="visually-hidden">فهرست</span> : 'فهرست'}</> },
        { value: 'grid', label: <><Icon name="grid" size="s" />{compact ? <span className="visually-hidden">شبکه‌ای</span> : 'شبکه‌ای'}</> },
        { value: 'cards', label: <><Icon name="largeCard" size="s" />{compact ? <span className="visually-hidden">کارت</span> : 'کارت'}</> },
      ]}
    />
  );
}

/**
 * محتوای کارت فایل (عکس + جزئیات) که امروز و فایل‌ها هر دو استفاده می‌کنند؛ قاب بیرونی (لینک یا دکمه) با خود صفحه است.
 * `flyName` فقط روی کارتی که در حال باز شدن است داده می‌شود تا فقط عکس همان کارت به پرونده پرواز کند.
 */
export function ListingCardContent({
  l,
  cover,
  flyName,
}: {
  l: Listing;
  cover: string | undefined;
  flyName?: string;
}) {
  const badge = statusLabel[l.status];
  return (
    <>
      <span className="pcard-media">
        {/* فقط خود عکس پرواز می‌کند؛ برچسب‌ها بیرون از آن‌اند تا وسط راه بزرگ و کش نیایند */}
        <span className="pcard-ph vt-cover" style={{ viewTransitionName: flyName }}>
          <Cover kind={l.kind} src={cover} sizes="(max-width: 600px) 100vw, 360px" />
        </span>
        <span className="pcard-tags">
          <Plaque value={l.plaque} deal={l.deal} />
          <span className={`pcard-deal d-${l.deal}`}>{dealLabel[l.deal]}</span>
        </span>
        {badge && <span className="pcard-st">{badge}</span>}
        {l.photoCount > 0 && (
          <span className="pcard-cnt num">
            <Icon name="cam" size="s" />
            {toFaDigits(l.photoCount)}
          </span>
        )}
      </span>
      <span className="pcard-bd">
        <span className="pcard-t" title={l.title}>{listingTitle(l)}</span>
        <span className="pcard-loc">
          <Icon name="pin" size="s" />
          <span>
            {l.neighborhood}
            {l.street ? `، ${l.street}` : ''}
          </span>
        </span>
        <span className="pcard-facts">
          {l.title && kindLabel[l.kind] + ' '}
          <b className="num">{formatArea(l.area)}</b> متر
          {hasBedrooms(l) && l.bedrooms > 0 && (
            <>
              {' '}
              · <b className="num">{toFaDigits(l.bedrooms)}</b> خواب
            </>
          )}
          {l.floor !== undefined && (
            <>
              {' '}
              · طبقه <b className="num">{floorLabel(l)}</b>
            </>
          )}
        </span>
        <span className="pcard-ft">
          <span style={{ minWidth: 0 }}>
            <b className="num">{headlinePrice(l)}</b>
            <small className="num">{secondaryPrice(l)}</small>
          </span>
        </span>
      </span>
    </>
  );
}
