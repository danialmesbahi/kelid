import { ReadOnlyError } from '../billing/readOnly';
import { useWrite } from '../layout/useWrite';
import { SectionSkeleton } from '../layout/PageSkeleton';
import { useRef, useState, type DragEvent } from 'react';
import { useNavigate } from 'react-router';
import { Icon } from '@kelid/ui';
import { dealLabel, guessColumns, headlinePrice, jalaliOf, listingPlace, listingTitle, parseCsv, sheetRows, sheetTemplate, SHEET_FIELDS, tehranDayKey, toFaDigits, type Listing, type SheetField, type SheetRow } from '@kelid/core';
import { useStore } from '../data';
import { FormExit } from '../layout/BackButton';
import { usePhone } from '../layout/usePhone';
import { Select } from '../layout/Select';
import { useToast } from '../layout/Toasts';
import { useMyId } from '../layout/Visibility';
import { readXlsx } from './xlsx';
import './import.css';

type Sheet = { name: string; table: string[][]; columns: Array<SheetField | null> };

const SKIP = '';
const FIELD_OPTIONS = [{ value: SKIP, label: 'وارد نشود' }, ...SHEET_FIELDS.map((f) => ({ value: f.field as string, label: f.label }))];
const PREVIEW = 6;

/** فایل انتخاب‌شده → جدول؛ اکسل قدیمی (xls) خوانده نمی‌شود و پیام روشن می‌گیرد. */
async function readTable(file: File): Promise<string[][]> {
  const name = file.name.toLowerCase();
  if (name.endsWith('.xls')) throw new Error('xls');
  if (name.endsWith('.csv') || name.endsWith('.txt') || file.type === 'text/csv') return parseCsv(await file.text());
  return readXlsx(await file.arrayBuffer());
}

/** پیش‌نمایش ردیف با همان عنوان و قیمتی که در فهرست فایل‌ها دیده می‌شود. */
const asListing = (l: NonNullable<SheetRow['listing']>) => ({ ...l, id: '', plaque: null, cover: 'f', photoCount: 0, createdAt: '', updatedAt: '' }) as Listing;

export function ImportPage() {
  // روی گوشی چیزی را نمی‌شود روی صفحه کشید؛ فقط نوع فایل را می‌گوییم
  const phone = usePhone();
  const store = useStore();
  const navigate = useNavigate();
  const toast = useToast();
  const write = useWrite();
  const me = useMyId();
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [error, setError] = useState('');
  const [over, setOver] = useState(false);
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [allSkipped, setAllSkipped] = useState(false);
  const [showCols, setShowCols] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const open = async (file: File | undefined) => {
    if (!file || saving || reading) return;
    setReading(true);
    setError('');
    try {
      const table = (await readTable(file)).filter((r, i) => i === 0 || r.some((c) => c.trim()));
      if (table.length < 2) return setError('در این فایل ردیفی پیدا نشد. ردیف اول باید نام ستون‌ها باشد و فایل‌ها از ردیف دوم.');
      const columns = guessColumns(table[0]!);
      setSheet({ name: file.name, table, columns });
      setAllSkipped(false);
      setShowCols(false);
    } catch (e) {
      setError(e instanceof Error && e.message === 'xls' ? 'این فایل اکسل قدیمی (xls) است. در اکسل «Save As» بزنید و نوع xlsx را انتخاب کنید.' : 'این فایل خوانده نشد. فایل اکسل (xlsx) یا CSV انتخاب کنید.');
    } finally {
      setReading(false);
    }
  };

  const rows = sheet ? sheetRows(sheet.table, sheet.columns, jalaliOf(tehranDayKey()).y) : [];
  const ready = rows.filter((r) => r.listing);
  const skipped = rows.filter((r) => r.error);
  const noted = ready.filter((r) => r.notes.length);
  const missingKey = sheet && (
    !sheet.columns.includes('neighborhood') || !sheet.columns.includes('area')
    || (!sheet.columns.includes('total') && !sheet.columns.includes('deposit'))
  );

  const setColumn = (i: number, f: string) =>
    setSheet((s) => {
      if (!s) return s;
      // هر فیلد فقط یک ستون: اگر جای دیگری انتخاب شده بود، آنجا خالی می‌شود.
      const columns = s.columns.map((c, j) => (j === i ? ((f || null) as SheetField | null) : c === f ? null : c));
      return { ...s, columns };
    });

  const save = async () => {
    if (!ready.length || saving) return;
    setSaving(true);
    try {
      const made = await store.addListings(ready.map((r) => ({ ...r.listing!, createdBy: me, cover: (['f', 'g', 'i', 'j'] as const)[Math.floor(Math.random() * 4)]!, photoCount: 0 })));
      navigate('/files', { replace: true, viewTransition: true });
      toast(`${toFaDigits(made.length)} فایل از جدول وارد شد`, {
        label: 'برگرداندن',
        run: () => void write(() => Promise.all(made.map((l) => store.archiveListing(l.id)))).then((ok) => { if (ok) toast('فایل‌های واردشده برداشته شدند'); }),
      });
    } catch (error) {
      setSaving(false);
      if (error instanceof ReadOnlyError) return;
      toast('فایل‌ها ثبت نشدند؛ دوباره امتحان کنید');
    }
  };

  const download = () => {
    const url = URL.createObjectURL(new Blob([sheetTemplate()], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'نمونه-فایل‌های-بوملک.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const drop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    void open(e.dataTransfer.files[0]);
  };

  return (
    <div className="lf-page">
      <div className="col lf-card">
        <header className="top lf-top">
          <FormExit fallback="/files" />
          <span className="b lf-title">ورود فایل‌ها از اکسل</span>
        </header>

        <div
          className={`col enter im-body ${over ? 'over' : ''}`}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false); }}
          onDrop={drop}
        >
          <input ref={input} type="file" hidden accept=".xlsx,.csv,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(e) => { void open(e.target.files?.[0]); e.target.value = ''; }} />
          {reading ? <SectionSkeleton kind="results" /> : !sheet ? (
            <>
              <div className="col im-hero">
                <span className="im-ic" aria-hidden="true"><Icon name="doc" size="l" /></span>
                <h1 className="t1" style={{ margin: 0 }}>فایل‌هایتان را از اکسل بیاورید</h1>
                <span className="mute">هر ردیف جدول یک فایل می‌شود و پیش از ثبت همه را می‌بینید.</span>
                <button type="button" className="btn btn-p btn-lg" onClick={() => input.current?.click()}><Icon name="up" size="s" />انتخاب فایل اکسل</button>
                <span className="xs mute">{over ? 'رها کنید تا خوانده شود' : phone ? 'فایل xlsx یا CSV' : 'یا فایل را روی همین صفحه بکشید · xlsx یا CSV'}</span>
              </div>
              {error && <span role="alert" className="im-err sm"><Icon name="warn" size="s" />{error}</span>}
              <ol className="im-steps">
                <li><b>ردیف اول، نام ستون‌ها</b><span>مثل «محله»، «متراژ»، «قیمت»، «نام مالک». بوملک خودش می‌شناسد.</span></li>
                <li><b>محله، متراژ و قیمت لازم است</b><span>برای فروش قیمت کل، برای رهن کامل مبلغ رهن و برای رهن و اجاره هر دو مبلغ ودیعه و اجاره ماهانه را وارد کنید.</span></li>
                <li><b>پیش از ثبت می‌بینید</b><span>اگر ستونی اشتباه شناخته شد، همان‌جا درستش کنید.</span></li>
              </ol>
              <button type="button" className="vf-undo sm" style={{ alignSelf: 'center' }} onClick={download}>جدول نمونه را بگیرید</button>
            </>
          ) : (
            <>
              <div className="col" style={{ gap: 6 }}>
                <span className="im-count">
                  <span className="num">{toFaDigits(ready.length)}</span>
                  <span>{ready.length ? 'فایل آماده ثبت' : 'فایلی آماده نیست'}</span>
                </span>
                <span className="rw sm mute" style={{ gap: 8, minWidth: 0 }}>
                  <Icon name="doc" size="s" />
                  <span className="im-name">{sheet.name}</span>
                  <span aria-hidden="true">·</span>
                  <button type="button" className="vf-undo sm" onClick={() => input.current?.click()}>فایل دیگر</button>
                </span>
              </div>
              {error && <span role="alert" className="im-err sm"><Icon name="warn" size="s" />{error}</span>}
              {missingKey && (
                <span role="alert" className="im-err sm"><Icon name="warn" size="s" />در بخش «ستون‌ها» محله، متراژ و قیمت کل یا ودیعه را مشخص کنید. برای رهن و اجاره، اجاره ماهانه هم لازم است.</span>
              )}

              {(skipped.length > 0 || noted.length > 0) && (
                <section className="im-warn">
                  <button type="button" className="im-warn-h sm" aria-expanded={allSkipped} onClick={() => setAllSkipped((v) => !v)}>
                    <Icon name="warn" size="s" />
                    <span className="sp">
                      {skipped.length > 0 && `${toFaDigits(skipped.length)} ردیف وارد نمی‌شود`}
                      {skipped.length > 0 && noted.length > 0 && ' · '}
                      {noted.length > 0 && `${toFaDigits(noted.length)} ردیف نکته دارد`}
                    </span>
                    <span className="im-more">{allSkipped ? 'بستن' : 'جزئیات'}</span>
                  </button>
                  {allSkipped && (
                    <ul className="im-lines">
                      {skipped.map((r) => <li key={r.line}>ردیف {toFaDigits(r.line)}: {r.error}</li>)}
                      {noted.map((r) => <li key={`n${r.line}`}>ردیف {toFaDigits(r.line)}: {r.notes.join('، ')}</li>)}
                    </ul>
                  )}
                </section>
              )}

              {ready.length > 0 && (
                <section className="col" style={{ gap: 10 }}>
                  <div className="col im-list stagger">
                    {ready.slice(0, PREVIEW).map((r) => {
                      const l = asListing(r.listing!);
                      return (
                        <div key={r.line} className="im-row">
                          <span className={`im-dot ${l.deal}`} aria-hidden="true" />
                          <span className="col" style={{ gap: 2, minWidth: 0, flex: 1 }}>
                            <span className="b">{listingTitle(l)}</span>
                            <span className="sm mute im-place">{listingPlace(l)}{l.owner.name ? ` · ${l.owner.name}` : ''}</span>
                          </span>
                          <span className="col" style={{ gap: 2, alignItems: 'flex-end' }}>
                            <span className="b num">{l.price.total || l.price.deposit ? headlinePrice(l) : '—'}</span>
                            <span className="xs mute">{dealLabel[l.deal]}</span>
                          </span>
                        </div>
                      );
                    })}
                    {ready.length > PREVIEW && <div className="im-row im-rest sm mute">و {toFaDigits(ready.length - PREVIEW)} فایل دیگر</div>}
                  </div>
                </section>
              )}

              <section className="col" style={{ gap: 12 }}>
                <button type="button" className="im-colbtn" aria-expanded={showCols || !!missingKey} onClick={() => setShowCols((v) => !v)}>
                  <span className="b">ستون‌ها</span>
                  <span className="sm mute sp">{toFaDigits(sheet.columns.filter(Boolean).length)} از {toFaDigits(sheet.columns.length)} ستون خوانده می‌شود</span>
                  <Icon name={showCols || missingKey ? 'up' : 'down'} size="s" />
                </button>
                {(showCols || missingKey) && (
                  <div className="im-cols">
                    {sheet.table[0]!.map((h, i) => (
                      <div key={i} className={`im-col ${sheet.columns[i] ? '' : 'off'}`}>
                        <span className="sm im-h" title={h}>{h.trim() || `ستون ${toFaDigits(i + 1)}`}</span>
                        <Select<string> label={`ستون ${h}`} value={sheet.columns[i] ?? SKIP} options={FIELD_OPTIONS} onChange={(v) => setColumn(i, v)} className="im-sel" />
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </>
          )}
        </div>

        {sheet && !reading && (
          <footer className="lf-foot">
            <div className="lf-foot-in">
              <span className="xs mute lf-kbd">بعد از ثبت هم هر فایل را می‌توانید جدا ویرایش کنید.</span>
              <span className="sp" />
              <button type="button" className="btn btn-p btn-lg lf-save" disabled={!ready.length || saving} onClick={() => void save()}>
                <Icon name="check" size="s" thick />
                {ready.length ? `ثبت ${toFaDigits(ready.length)} فایل` : 'فایلی برای ثبت نیست'}
              </button>
            </div>
          </footer>
        )}
      </div>
    </div>
  );
}
