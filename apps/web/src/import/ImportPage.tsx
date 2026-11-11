import { useRef, useState, type DragEvent } from 'react';
import { useNavigate } from 'react-router';
import { Icon } from '@kelid/ui';
import { guessColumns, headlinePrice, jalaliOf, listingPlace, listingTitle, parseCsv, sheetRows, sheetTemplate, SHEET_FIELDS, tehranDayKey, toFaDigits, type Listing, type SheetField, type SheetRow } from '@kelid/core';
import { useStore } from '../data';
import { useGoBack } from '../layout/useGoBack';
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
  const store = useStore();
  const navigate = useNavigate();
  const toast = useToast();
  const me = useMyId();
  const goBack = useGoBack();
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [error, setError] = useState('');
  const [over, setOver] = useState(false);
  const [saving, setSaving] = useState(false);
  const [allSkipped, setAllSkipped] = useState(false);
  const [showCols, setShowCols] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const open = async (file: File | undefined) => {
    if (!file) return;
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
    }
  };

  const rows = sheet ? sheetRows(sheet.table, sheet.columns, jalaliOf(tehranDayKey()).y) : [];
  const ready = rows.filter((r) => r.listing);
  const skipped = rows.filter((r) => r.error);
  const noted = ready.filter((r) => r.notes.length);
  const missingKey = sheet && (!sheet.columns.includes('neighborhood') || !sheet.columns.includes('area'));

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
        run: () => void Promise.all(made.map((l) => store.archiveListing(l.id))).then(() => toast('فایل‌های واردشده برداشته شدند')),
      });
    } catch {
      setSaving(false);
      toast('فایل‌ها ثبت نشدند؛ دوباره امتحان کنید');
    }
  };

  const download = () => {
    const url = URL.createObjectURL(new Blob([sheetTemplate()], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'نمونه-فایل‌های-کلید.csv';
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
          <button type="button" className="btn btn-back" onClick={() => goBack('/files')}><Icon name="back" size="s" />برگشت</button>
          <span className="b lf-title">ورود فایل‌ها از اکسل</span>
        </header>

        <div className="col enter" style={{ width: '100%', maxWidth: 760, margin: '0 auto', padding: '28px 20px 40px', gap: 24, flex: 1 }}>
          <input ref={input} type="file" hidden accept=".xlsx,.csv,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(e) => { void open(e.target.files?.[0]); e.target.value = ''; }} />
          {!sheet ? (
            <>
              <div
                className={`im-drop ${over ? 'over' : ''}`}
                onDragOver={(e) => { e.preventDefault(); setOver(true); }}
                onDragLeave={() => setOver(false)}
                onDrop={drop}
              >
                <span className="im-ic" aria-hidden="true"><Icon name="doc" /></span>
                <span className="t2">جدول فایل‌هایتان را بیاورید</span>
                <span className="mute sm">فایل اکسل (xlsx) یا CSV را اینجا بکشید یا انتخاب کنید. هر ردیف یک فایل می‌شود.</span>
                <button type="button" className="btn btn-p btn-lg" onClick={() => input.current?.click()}><Icon name="up" size="s" />انتخاب فایل</button>
              </div>
              {error && <span role="alert" className="im-err sm"><Icon name="warn" size="s" />{error}</span>}
              <div className="col im-help">
                <span className="b sm">جدول چه شکلی باشد؟</span>
                <span className="sm mute">ردیف اول نام ستون‌ها باشد، مثل «محله»، «متراژ»، «قیمت»، «نام مالک». کلید ستون‌ها را خودش می‌شناسد و پیش از ثبت نشانتان می‌دهد.</span>
                <span className="sm mute">برای هر فایل «محله» و «متراژ» لازم است؛ بقیه اختیاری‌اند.</span>
                <button type="button" className="vf-undo sm" onClick={download}>دانلود جدول نمونه</button>
              </div>
            </>
          ) : (
            <>
              <div className="im-sum">
                <span className="im-ic" aria-hidden="true"><Icon name="doc" size="s" /></span>
                <span className="col" style={{ gap: 2, minWidth: 0, flex: 1 }}>
                  <span className="b im-name">{sheet.name}</span>
                  <span className="sm mute">
                    {toFaDigits(ready.length)} فایل آماده
                    {skipped.length > 0 && ` · ${toFaDigits(skipped.length)} ردیف کنار می‌رود`}
                  </span>
                </span>
                <button type="button" className="btn btn-g" onClick={() => input.current?.click()}>فایل دیگر</button>
              </div>
              {error && <span role="alert" className="im-err sm"><Icon name="warn" size="s" />{error}</span>}

              {ready.length > 0 && (
                <section className="col" style={{ gap: 12 }}>
                  <span className="t2">پیش‌نمایش</span>
                  <div className="col im-list stagger">
                    {ready.slice(0, PREVIEW).map((r) => {
                      const l = asListing(r.listing!);
                      return (
                        <div key={r.line} className="im-row">
                          <span className={`plq s ${l.deal === 'rent' ? 'r' : l.deal === 'full' ? 'f' : ''}`} style={{ minWidth: 12, width: 12, height: 12, padding: 0, borderRadius: 3, boxShadow: 'none' }} />
                          <span className="col" style={{ gap: 2, minWidth: 0, flex: 1 }}>
                            <span className="sm b">{listingTitle(l)}</span>
                            <span className="xs mute im-place">{listingPlace(l)}{l.owner.name ? ` · ${l.owner.name}` : ''}</span>
                          </span>
                          <span className="sm num">{l.price.total || l.price.deposit ? headlinePrice(l) : '—'}</span>
                        </div>
                      );
                    })}
                  </div>
                  {ready.length > PREVIEW && <span className="xs mute">و {toFaDigits(ready.length - PREVIEW)} فایل دیگر</span>}
                </section>
              )}

              {(skipped.length > 0 || noted.length > 0) && (
                <section className="col im-warn" style={{ gap: 6 }}>
                  <span className="sm b"><Icon name="warn" size="s" /> این ردیف‌ها را نگاه کنید</span>
                  {(allSkipped ? skipped : skipped.slice(0, 5)).map((r) => (
                    <span key={r.line} className="sm">ردیف {toFaDigits(r.line)}: {r.error}؛ وارد نمی‌شود.</span>
                  ))}
                  {!allSkipped && skipped.length > 5 && (
                    <button type="button" className="vf-undo sm" onClick={() => setAllSkipped(true)}>{toFaDigits(skipped.length - 5)} ردیف دیگر</button>
                  )}
                  {noted.slice(0, 5).map((r) => (
                    <span key={`n${r.line}`} className="sm">ردیف {toFaDigits(r.line)}: {r.notes.join('، ')}.</span>
                  ))}
                </section>
              )}
              <section className="col" style={{ gap: 12 }}>
                <div className="rw" style={{ gap: 10, alignItems: 'center' }}>
                  <span className="t2">ستون‌ها</span>
                  <span className="sm mute">{toFaDigits(sheet.columns.filter(Boolean).length)} ستون شناخته شد</span>
                  <span className="sp" />
                  {!missingKey && (
                    <button type="button" className="vf-undo sm" aria-expanded={showCols} onClick={() => setShowCols((v) => !v)}>{showCols ? 'بستن' : 'دیدن و تغییر ستون‌ها'}</button>
                  )}
                </div>
                {missingKey && (
                  <span role="alert" className="im-err sm"><Icon name="warn" size="s" />ستون «محله» و «متراژ» لازم است؛ از فهرست زیر مشخصشان کنید.</span>
                )}
                {(showCols || missingKey) && (
                  <div className="im-cols">
                    {sheet.table[0]!.map((h, i) => (
                      <div key={i} className={`im-col ${sheet.columns[i] ? '' : 'off'}`}>
                        <span className="sm im-h" title={h}>{h.trim() || `ستون ${toFaDigits(i + 1)}`}</span>
                        <Icon name="chl" size="s" />
                        <Select<string> label={`ستون ${h}`} value={sheet.columns[i] ?? SKIP} options={FIELD_OPTIONS} onChange={(v) => setColumn(i, v)} className="im-sel" />
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </>
          )}
        </div>

        {sheet && (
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
