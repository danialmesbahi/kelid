import { useWrite } from '../layout/useWrite';
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router';
import { CheckBox, Cover, Icon, Plaque } from '@kelid/ui';
import {
  addDays, checklistFor, dealCommission, dealLabel, formatJalaliDay, formatToman, listingTitle, suggestedCommission, tehranDayKey, toFaDigits,
  type Client, type Deal, type DealStage, type Listing, type NewDeal,
} from '@kelid/core';
import { useStore } from '../data';
import { useToast } from '../layout/Toasts';
import { useConfirm } from '../layout/ConfirmDialog';
import { Select } from '../layout/Select';
import { coverUrl, useCoverThumbs } from '../photos/photos';
import { JalaliPicker } from '../visits/JalaliPicker';
import { VisitDialog } from '../visits/VisitDialog';
import { STAGES, STAGE_LABEL, amountText, parseAmount } from './actions';

/** فیلد مبلغ: هنگام نوشتن ارقام فارسی و جداکننده می‌گیرد، با بیرون رفتن ذخیره می‌شود. */
function Money({ label, value, onSave, hint }: { label: string; value?: number; onSave: (v: number | undefined) => void; hint?: string }) {
  const [text, setText] = useState(amountText(value));
  const [last, setLast] = useState(value);
  // اگر مقدار از بیرون عوض شد (مثلاً «اعمال پیشنهاد» یا برگرداندن)، فیلد هم عوض شود.
  if (value !== last) {
    setLast(value);
    setText(amountText(value));
  }
  return (
    <label className="lbl">
      {label}
      <span className="dl-money">
        <input
          className="fld num"
          inputMode="numeric"
          value={text}
          onChange={(e) => setText(amountText(parseAmount(e.target.value)))}
          onBlur={() => { if (parseAmount(text) !== value) onSave(parseAmount(text)); }}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        />
        <span className="xs mute">تومان</span>
      </span>
      {hint && <span className="hint">{hint}</span>}
    </label>
  );
}

/**
 * پروندهٔ یک معامله، پنجره‌ای وسط صفحه: مرحله‌ها بالا، مبلغ و کمیسیون و روز محضر یک طرف، چک‌لیست قرارداد طرف دیگر.
 * هر تغییر همان لحظه ذخیره می‌شود؛ دکمهٔ ذخیره ندارد.
 */
export function DealPanel({ d, l, clients, onMove, onClose }: {
  d: Deal; l?: Listing; clients: Client[]; onMove: (s: DealStage) => Promise<(() => void) | undefined>; onClose: () => void;
}) {
  const store = useStore();
  const toast = useToast();
  const write = useWrite();
  const [confirm, confirmDialog] = useConfirm();
  const thumbs = useCoverThumbs();
  const [notes, setNotes] = useState(d.notes ?? '');
  const [picker, setPicker] = useState(false);
  const [visit, setVisit] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const today = tehranDayKey();
  const items = l ? checklistFor(l.deal) : [];
  const doneCount = items.filter((i) => d.checklist.includes(i.id)).length;
  const lease = l && l.deal !== 'sale';
  const suggestion = l ? suggestedCommission(l.deal, d.price, d.rent) : 0;
  const stageIdx = STAGES.findIndex((s) => s.id === d.stage);
  // رفتن به مرحلهٔ دیگر باید در خود پنجره دیده شود، نه فقط در اعلان: خط تا مرحلهٔ تازه پر می‌شود و دایره‌اش می‌پرد.
  // bump با هر تغییر مرحله یکی زیاد می‌شود و کلید حرکت‌هاست تا با هر بار زدن دوباره پخش شوند؛ با باز شدن پنجره صفر است.
  const [seen, setSeen] = useState({ stage: d.stage, idx: stageIdx, bump: 0, fwd: false });
  if (seen.stage !== d.stage) setSeen({ stage: d.stage, idx: stageIdx, bump: seen.bump + 1, fwd: stageIdx > seen.idx && stageIdx > 0 });
  const bump = seen.bump;
  const cur = STAGES[stageIdx];
  // «برگرداندن» همین‌جا کنار مرحله‌ها، نه در اعلانی که روی پنجره بیفتد
  const [undo, setUndo] = useState<{ run: () => void; to: DealStage } | null>(null);
  const move = (stage: DealStage) => {
    const from = d.stage;
    void onMove(stage).then((run) => run && setUndo({ run, to: from }));
  };
  const undoBtn = undo && bump > 0 && (
    <button type="button" className="dl-undo" onClick={() => { undo.run(); setUndo(null); }}>
      برگرداندن به «{STAGE_LABEL[undo.to]}»
    </button>
  );

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    return () => prev?.focus();
  }, []);

  const save = (patch: Partial<NewDeal>) => void write(() => store.updateDeal(d.id, patch));
  // مبلغ و یادداشت با blur ذخیره می‌شوند؛ قبل از بستن، فیلد فعال را blur می‌کنیم تا نوشته‌ها با Esc یا کلیک بیرون گم نشوند.
  const close = useCallback(() => {
    if (ref.current?.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
    onClose();
  }, [onClose]);
  // روی window تا هر جای پنل فوکوس باشد کار کند؛ پنجرهٔ قرار، Esc خودش را نگه می‌دارد.
  useEffect(() => {
    if (visit) return;
    const onKey = (e: globalThis.KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [visit, close]);
  const toggle = (id: string, on: boolean) => save({ checklist: on ? [...d.checklist, id] : d.checklist.filter((x) => x !== id) });
  const ring = items.length ? doneCount / items.length : 0;

  // «سر نگرفت» معامله را در سابقه نگه می‌دارد و فایل را دوباره موجود می‌کند؛ «حذف» پرونده را کلاً پاک می‌کند (برای ثبت اشتباه).
  const endActions = (cls: string) => (
    <>
      {d.stage !== 'lost' && (
        <button type="button" className={`${cls} dl-ft-lost`} title="معامله انجام نشد؛ در سابقه می‌ماند و فایل دوباره موجود می‌شود" onClick={() => move('lost')}>
          <Icon name="out" size="s" />
          معامله سر نگرفت
        </button>
      )}
      <button
        type="button"
        className={`${cls} dl-ft-del`}
        title="پرونده این معامله کلاً پاک می‌شود؛ برای معامله‌ای که اشتباه ثبت شده"
        onClick={async () => {
          if (!(await confirm({
            title: 'پرونده این معامله حذف شود؟',
            text: `${l ? `پرونده معامله ${listingTitle(l)} پاک می‌شود و در سابقه و گزارش‌ها نمی‌آید.` : 'پرونده این معامله پاک می‌شود.'} اگر فقط معامله انجام نشده، «معامله سر نگرفت» را بزنید.`,
            yes: 'بله، حذف شود',
            danger: true,
          }))) return;
          if (!(await write(() => store.archiveDeal(d.id)))) return;
          onClose();
          toast('معامله حذف شد', { label: 'برگرداندن', run: () => void write(() => store.restoreDeal(d.id)) });
        }}
      >
        <Icon name="trash" size="s" />
        حذف پرونده
      </button>
    </>
  );

  return createPortal(
    <div className="overlay dl-ov" onMouseDown={close}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label="پرونده معامله" tabIndex={-1} className={`dl-panel${items.length ? ' wide' : ''}`} onMouseDown={(e) => e.stopPropagation()}>
        <header className="dl-p-hd">
          <span className="dl-p-cover">{l && <Cover kind={l.kind} src={coverUrl(thumbs, l.id)} />}</span>
          <div className="col" style={{ minWidth: 0, flex: 1, gap: 3 }}>
            <span className="rw" style={{ gap: 8 }}>
              {l && <Plaque value={l.plaque} deal={l.deal} size="s" />}
              <span className="xs mute">{l ? dealLabel[l.deal] : ''}</span>
            </span>
            <h2 className="t2 dl-ell">{l ? listingTitle(l) : 'فایل حذف شده'}</h2>
            {l && <Link viewTransition replace to={`/files/${l.id}`} className="lnk xs">پرونده فایل</Link>}
          </div>
          {/* «بستن» با نوشته، تا با «سر نگرفت» و «حذف» اشتباه نشود: فقط پنجره بسته می‌شود و معامله دست نمی‌خورد. */}
          <button type="button" className="btn btn-s dl-close" onClick={close}><Icon name="x" size="s" />بستن</button>
        </header>

        <div className="dl-p-bd">
          <nav className="dl-stepper" aria-label="مرحله معامله">
            {STAGES.map((s, i) => {
              const on = d.stage === s.id;
              const wipe = on && bump > 0 && seen.fwd;
              return (
                <button
                  key={s.id}
                  type="button"
                  aria-current={on ? 'step' : undefined}
                  className={`dl-st${i < stageIdx ? ' past' : ''}${on ? ' on' : ''}${wipe ? ' wiping' : ''}`}
                  onClick={() => move(s.id)}
                >
                  {wipe && <span key={bump} className="dl-st-wipe" aria-hidden="true" />}
                  <span key={on && bump ? `on${bump}` : 'dot'} className={`dl-st-dot num${on && bump ? ' pop' : ''}${wipe ? ' late' : ''}`}>
                    {i < stageIdx ? <Icon name="check" size="s" thick /> : toFaDigits(i + 1)}
                  </span>
                  <span className="dl-st-l">{s.label}</span>
                </button>
              );
            })}
          </nav>
          {cur && (
            <p key={bump} className={`dl-st-now xs${bump ? ' fresh' : ''}${d.stage === 'done' ? ' done' : ''}`} role="status">
              <Icon name="check" size="s" thick />
              <span>الان در مرحله <b>«{cur.label}»</b> · {cur.hint}</span>
              {undoBtn}
            </p>
          )}
          {d.stage === 'lost' && (
            <p key={bump} className={`dl-st-now xs lost${bump ? ' fresh' : ''}`} role="status">
              <Icon name="out" size="s" />
              <span>این معامله سر نگرفته؛ با زدن یکی از مرحله‌ها به جریان برمی‌گردد.</span>
              {undoBtn}
            </p>
          )}

          <div className="dl-p-cols">
            <div className="dl-p-main">
              <div className="lbl">
                <span>مشتری</span>
                <Select<string>
                  label="مشتری"
                  value={d.clientId ?? ''}
                  onChange={(v) => save({ clientId: v || undefined })}
                  options={[{ value: '', label: 'بدون مشتری' }, ...clients.map((c) => ({ value: c.id, label: c.name, hint: toFaDigits(c.phone) }))]}
                />
              </div>

              <div className="dl-grid2">
                <Money label={lease ? 'ودیعه' : 'قیمت توافقی'} value={d.price} onSave={(price) => save({ price })} />
                {l?.deal === 'rent' && <Money label="اجاره ماهانه" value={d.rent} onSave={(rent) => save({ rent })} />}
              </div>

              <section className="dl-box">
                <div className="rw" style={{ gap: 10 }}>
                  <span className="t3">کمیسیون</span>
                  <span className="sp" />
                  <span className="dl-comm-total num">{dealCommission(d) ? formatToman(dealCommission(d)) : '—'}</span>
                </div>
                <div className="dl-grid2">
                  <Money label={lease ? 'از مستأجر' : 'از خریدار'} value={d.commissionBuyer} onSave={(commissionBuyer) => save({ commissionBuyer })} />
                  <Money label={lease ? 'از موجر' : 'از فروشنده'} value={d.commissionSeller} onSave={(commissionSeller) => save({ commissionSeller })} />
                </div>
                {suggestion > 0 && (suggestion !== d.commissionBuyer || suggestion !== d.commissionSeller) && (
                  <div className="dl-suggest">
                    <Icon name="spark" size="s" />
                    <span className="sp xs">
                      پیشنهاد: <b className="num">{formatToman(suggestion)}</b> از هر طرف
                      <span className="mute"> ({lease ? 'یک‌چهارم اجاره یک ماه' : 'نیم درصد قیمت'}؛ با تعرفه شهرتان تطبیق دهید)</span>
                    </span>
                    <button type="button" className="btn btn-s" style={{ height: 34, padding: '0 12px', fontSize: 13.5 }} onClick={() => save({ commissionBuyer: suggestion, commissionSeller: suggestion })}>اعمال</button>
                  </div>
                )}
              </section>

              <section className="col" style={{ gap: 8 }}>
                <div className="rw" style={{ gap: 8 }}>
                  <span className="t3">{l?.deal === 'sale' ? 'روز محضر' : 'روز امضا'}</span>
                  <span className="sp" />
                  <span className="sm b">{d.dueDay ? formatJalaliDay(d.dueDay) : 'تعیین نشده'}</span>
                </div>
                <div className="vd-days">
                  {[{ k: today, l: 'امروز' }, { k: addDays(today, 1), l: 'فردا' }, { k: addDays(today, 7), l: 'هفته بعد' }].map((q) => (
                    <button key={q.k} type="button" className="vd-chip" aria-pressed={d.dueDay === q.k} onClick={() => save({ dueDay: q.k })}>{q.l}</button>
                  ))}
                  <button type="button" className="vd-chip" aria-expanded={picker} onClick={() => setPicker((v) => !v)}><Icon name="cal" size="s" />تقویم</button>
                  {d.dueDay && <button type="button" className="vd-chip" onClick={() => save({ dueDay: undefined })}>بدون روز</button>}
                </div>
                {picker && <JalaliPicker value={d.dueDay ?? today} onChange={(k) => { save({ dueDay: k }); setPicker(false); }} label="روز محضر" />}
                {d.dueDay && (
                  <button type="button" className="lnk sm" style={{ alignSelf: 'flex-start', border: 0, background: 'none', padding: '4px 0' }} onClick={() => setVisit(true)}>
                    + ثبت قرار امضا در تقویم
                  </button>
                )}
              </section>
            </div>

            <div className="dl-p-side">
              {items.length > 0 && (
                <section className="dl-p-check">
                  <div className="rw" style={{ gap: 10, marginBottom: 4 }}>
                    <span className="dl-ring" style={{ '--p': ring } as CSSProperties} aria-hidden="true"><span className="num">{toFaDigits(Math.round(ring * 100))}٪</span></span>
                    <span className="col">
                      <span className="t3">چک‌لیست قرارداد</span>
                      <span className="xs mute num">{toFaDigits(doneCount)} از {toFaDigits(items.length)} آماده است</span>
                    </span>
                  </div>
                  {items.map((it) => {
                    const on = d.checklist.includes(it.id);
                    return (
                      <label key={it.id} className={`dl-check${on ? ' on' : ''}`}>
                        <CheckBox checked={on} onChange={(v) => toggle(it.id, v)} label={it.label} size={22} />
                        <span className="sm">{it.label}</span>
                      </label>
                    );
                  })}
                </section>
              )}
              <label className="lbl">
                یادداشت
                <textarea className="fld" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} onBlur={() => notes !== (d.notes ?? '') && save({ notes: notes.trim() || undefined })} placeholder="شرط‌ها، قول‌ها، تاریخ تحویل…" />
              </label>
            </div>
          </div>
          {/* گوشی: فقط دکمهٔ مرحلهٔ بعد پایین می‌چسبد؛ «سر نگرفت» و «حذف» کارهای کم‌پیش‌آمدند و ته پرونده، آرام، می‌آیند */}
          <div className="dl-p-end">{endActions('btn btn-g')}</div>
        </div>

        <footer className="dl-p-ft">
          {endActions('btn')}
          <span className="sp" />
          {d.stage !== 'done' && d.stage !== 'lost' && (
            <button type="button" className="btn btn-p" onClick={() => move(STAGES[Math.min(stageIdx + 1, STAGES.length - 1)]!.id)}>
              <span key={bump} className={`dl-ft-l${bump ? ' fresh' : ''}`}>
                {stageIdx === STAGES.length - 2 ? 'معامله تمام شد' : `رفتن به «${STAGES[stageIdx + 1]?.label}»`}
                <Icon name="chl" size="s" />
              </span>
            </button>
          )}
        </footer>
      </div>
      {confirmDialog}
      {visit && <VisitDialog preset={{ listingId: d.listingId, clientId: d.clientId, day: d.dueDay, time: '10:00', kind: 'signing' }} onClose={() => setVisit(false)} />}
    </div>,
    document.getElementById('root') ?? document.body,
  );
}
