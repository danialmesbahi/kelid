import { useFileOnly } from '../billing/LicenseUi';
import { useWrite } from '../layout/useWrite';
import { memo, useCallback, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Art, CheckBox, Cover, Icon, Plaque, Segmented } from '@kelid/ui';
import { bestMatches, dealLabel, describeMatch, formatToman, listingTitle, requestedNeighborhoods, toFaDigits, type Client } from '@kelid/core';
import { useQuery, useStore } from '../data';
import { clientsQuery } from '../queries';
import { PageSkeleton } from '../layout/PageSkeleton';
import { useToast } from '../layout/Toasts';
import { useConfirm } from '../layout/ConfirmDialog';
import { BackButton } from '../layout/BackButton';
import { CallLink } from '../layout/CallLink';
import { VisitDialog } from '../visits/VisitDialog';
import { coverUrl, useCoverThumbs } from '../photos/photos';
import { useNarrow, usePhone } from '../layout/usePhone';
import { Select } from '../layout/Select';
import { useProgressive } from '../layout/useProgressive';
import { inScope, type Scope } from '../layout/Visibility';
import { NewClientIcon } from '../layout/NewClientIcon';

type Kind = 'all' | 'buy' | 'rent';

export function initial(name: string): string {
  return name.replace(/^(آقای|خانم|خانوادهٔ?)\s*/, '').charAt(0);
}

// مشتریِ فایل فروشی خریدار است؛ «فروش» برای او برعکس خوانده می‌شود.
const needDeal: Record<Client['need']['deal'], string> = { ...dealLabel, sale: 'خرید' };

function needSummary(c: Client): string {
  const n = c.need;
  const parts = [needDeal[n.deal]];
  if (n.bedroomsMin) parts.push(`${toFaDigits(n.bedroomsMin)} خواب`);
  const first = requestedNeighborhoods(n)[0];
  if (first) parts.push(toFaDigits(first));
  if (n.budgetMax) parts.push(`تا ${formatToman(n.budgetMax)}`);
  return parts.join(' · ');
}

// بازهٔ نیمه‌کاره («— تا —») برای کاربر معنایی ندارد؛ هر حالت جملهٔ خودش را دارد.
function areaText(c: Client): string {
  const { areaMin: lo, areaMax: hi } = c.need;
  if (lo && hi) return `${toFaDigits(lo)} تا ${toFaDigits(hi)} متر`;
  if (lo) return `از ${toFaDigits(lo)} متر`;
  if (hi) return `تا ${toFaDigits(hi)} متر`;
  return 'فرقی ندارد';
}

function budgetText(c: Client): string {
  const n = c.need;
  if (n.deal === 'rent' && n.rentMax) return `${n.budgetMax ? `ودیعه ${formatToman(n.budgetMax)}` : 'ودیعه —'} · اجاره ${formatToman(n.rentMax)}`;
  return n.budgetMax ? formatToman(n.budgetMax) : '—';
}

export function ClientsPage() {
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState<Scope>('public');
  const [kind, setKind] = useState<Kind>('all');
  // کلید هر تیک «مشتری:فایل» است تا تیک‌های یک مشتری روی پروفایل مشتری بعدی نماند
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const store = useStore();
  const toast = useToast();
  const write = useWrite();
  const [confirm, confirmDialog] = useConfirm();
  const [visitFor, setVisitFor] = useState<string | null>(null);
  const phone = usePhone();
  // آیپد عمودی هم مثل گوشی: یا فهرست یا پروفایل، چون کنار هم جا نمی‌شوند
  const narrow = useNarrow();
  const basic = useFileOnly();
  const data = useQuery(clientsQuery.key, clientsQuery.fn);
  const thumbs = useCoverThumbs();
  const setParamsRef = useRef(setParams);
  setParamsRef.current = setParams;
  const pick = useCallback((id: string) => setParamsRef.current({ c: id }), []);
  // مشتری‌ای که مستقیم باز شده (همین حالا ثبت شد یا از جستجو آمد) بخش خودش را نشان می‌دهد.
  const asked = data?.clients.find((c) => c.id === params.get('c'));
  const scope: Scope = asked ? (asked.private ? 'private' : 'public') : tab;
  const setScope = (s: Scope) => {
    setTab(s);
    if (s !== scope) setParams({});
  };
  const scoped = data ? data.clients.filter((c) => inScope(c, scope)) : [];
  const list = scoped.filter((c) => kind === 'all' || (kind === 'buy' ? c.need.deal === 'sale' : c.need.deal !== 'sale'));
  const shown = useProgressive(list.length);
  if (!data) return <PageSkeleton kind={narrow && params.has('c') ? 'profile' : 'clients'} />;

  // مشتری خواسته‌شده از همهٔ مشتری‌ها پیدا می‌شود، نه از فهرستِ فیلترشده؛ وگرنه دکمهٔ تماس مال کس دیگری می‌شد.
  // روی گوشی بدون انتخاب، پروفایلی نیست؛ اولین ردیف فقط برای نمای کنار هم است.
  const cur = asked ?? (narrow ? undefined : list[0]);
  const matches = !basic && cur ? bestMatches(data.listings, cur.need).slice(0, 5) : [];
  const archiveCur = async () => {
    if (!cur) return;
    const c = cur;
    if (!(await confirm({ title: `${c.name} حذف شود؟`, text: 'این مشتری از فهرست مشتری‌ها برداشته و بایگانی می‌شود.', yes: 'بله، حذف شود', danger: true }))) return;
    if (!(await write(() => store.archiveClient(c.id)))) return;
    setParams({});
    toast(`${c.name} بایگانی شد`, { label: 'برگرداندن', run: () => { void write(() => store.restoreClient(c.id)).then((ok) => { if (ok) setParams({ c: c.id }); }); } });
  };
  const pk = (listingId: string) => `${cur?.id ?? ''}:${listingId}`;
  const pickedIds = matches.filter((m) => picked[pk(m.listing.id)]).map((m) => m.listing.id);
  // روی گوشی یا فهرست دیده می‌شود یا پروفایل یک مشتری، نه هر دو زیر هم.
  const chosen = !!asked;
  const showList = !narrow || !chosen;
  const showProfile = !narrow || chosen;
  const waiting = data.clients.filter((c) => c.waitingForNews).length;

  return (
    <>
      {/* گوشی: همان چیدمان صفحهٔ فایل‌ها؛ عنوان، زیرش دو دکمهٔ کوچک کشویی و دکمهٔ افزودن */}
      {phone ? (
        !chosen && <>
          <div className="hd" style={{ paddingBottom: 14 }}>
            <div className="col" style={{ gap: 2 }}>
              <h1 className="t1">مشتری‌ها</h1>
              <span className="mute sm">{toFaDigits(list.length)} مشتری{waiting > 0 ? ` · ${toFaDigits(waiting)} نفر منتظر خبر` : ''}</span>
            </div>
          </div>
          <div className="fl-bar">
            <Select<Kind>
              label="نوع درخواست"
              className={`fl-pill${kind !== 'all' ? ' on' : ''}`}
              value={kind}
              onChange={setKind}
              options={(['all', 'buy', 'rent'] as Kind[]).map((k) => ({
                value: k,
                label: k === 'all' ? 'همه درخواست‌ها' : k === 'buy' ? 'خرید' : 'اجاره و رهن',
                hint: `${toFaDigits(scoped.filter((c) => k === 'all' || (k === 'buy' ? c.need.deal === 'sale' : c.need.deal !== 'sale')).length)} مشتری`,
                lead: k === 'all' ? undefined : <span className={`fl-dot ${k === 'buy' ? 'sale' : 'rent'}`} aria-hidden="true" />,
              }))}
            />
            <Select<Scope>
              label="دسترسی مشتری"
              className={`fl-pill${scope !== 'public' ? ' on' : ''}`}
              value={scope}
              onChange={setScope}
              options={(['public', 'private'] as Scope[]).map((s) => ({
                value: s,
                label: s === 'public' ? 'عمومی' : 'خصوصی',
                hint: `${toFaDigits(data.clients.filter((c) => inScope(c, s)).length)} مشتری${s === 'public' ? ' · همکاران هم می‌بینند' : ' · فقط خودتان می‌بینید'}`,
                lead: <Icon name={s === 'public' ? 'users' : 'lock'} size="s" />,
              }))}
            />
            {/* «مشتری جدید» ته ردیف فیلترها، روبه‌روی «عمومی»؛ آیکون اختصاصی آدمک و «+» تا معلوم باشد چه می‌کند (خواستهٔ مهدی) */}
            <Link viewTransition className="ib ghost fl-new" to="/clients/new" aria-label="مشتری جدید" title="مشتری جدید"><NewClientIcon /></Link>
          </div>
        </>
      ) : (
        <div className="hd cl-hd" style={{ paddingBottom: 16, borderBottom: '1px solid var(--line)' }}>
          <div className="col" style={{ gap: 2 }}>
            <h1 className="t1">مشتری‌ها</h1>
            <span className="mute sm">{toFaDigits(data.clients.length)} مشتری در جستجو · {toFaDigits(data.clients.filter((c) => c.waitingForNews).length)} نفر منتظر خبر شما</span>
          </div>
          <span className="sp" />
          <Link viewTransition className="btn btn-p" to="/clients/new"><Icon name="plus" size="s" thick />مشتری جدید</Link>
          {/* الگوی سرصفحه: عنوان و دکمهٔ اصلی در یک ردیف، فیلترها زیرش */}
          <div className="rw cl-filters" style={{ gap: 12 }}>
          <Segmented<Scope>
            label="مشتری‌های عمومی یا خصوصی"
            value={scope}
            onChange={setScope}
            options={[
              { value: 'public', label: <><Icon name="users" size="s" />عمومی <span className="num faint" style={{ fontWeight: 500 }}>{toFaDigits(data.clients.filter((c) => !c.private).length)}</span></> },
              { value: 'private', label: <><Icon name="lock" size="s" />خصوصی <span className="num faint" style={{ fontWeight: 500 }}>{toFaDigits(data.clients.filter((c) => c.private).length)}</span></> },
            ]}
          />
          <Segmented<Kind> label="نوع درخواست" value={kind} onChange={setKind} options={[{ value: 'all', label: 'همه' }, { value: 'buy', label: 'خرید' }, { value: 'rent', label: 'اجاره' }]} />
          </div>
        </div>
      )}

      {data.clients.length === 0 && (
        <div className="col" style={{ padding: '64px 16px', textAlign: 'center', gap: 6, alignItems: 'center' }}>
          <Art eager name="empty-clients" sizes="200px" className="empty-art" />
          <span className="t2">هنوز مشتری‌ای ثبت نشده</span>
          <span className="mute sm">نیاز و اطلاعات تماس هر خریدار یا مستأجر را ثبت کنید.</span>
          <Link viewTransition className="btn btn-p" to="/clients/new" style={{ marginTop: 10 }}>ثبت اولین مشتری</Link>
        </div>
      )}
      {data.clients.length > 0 && scoped.length === 0 && (
        <div className="col" style={{ padding: '64px 16px', textAlign: 'center', gap: 6, alignItems: 'center' }}>
          <span className="t2">{scope === 'private' ? 'مشتری خصوصی ندارید' : 'مشتری عمومی ندارید'}</span>
          <span className="mute sm">{scope === 'private' ? 'مشتری‌ای که موقع ثبت «خصوصی» شود فقط برای خودتان اینجا می‌آید.' : 'مشتری‌های عمومی را همه همکاران دفتر می‌بینند.'}</span>
          <button type="button" className="btn btn-g" onClick={() => setScope(scope === 'private' ? 'public' : 'private')} style={{ marginTop: 10 }}>{scope === 'private' ? 'مشتری‌های عمومی' : 'مشتری‌های خصوصی'}</button>
        </div>
      )}
      {scoped.length > 0 && list.length === 0 && (
        <div className="col" style={{ padding: '64px 16px', textAlign: 'center', gap: 6, alignItems: 'center' }}>
          <span className="t2">{kind === 'buy' ? 'مشتری خرید ندارید' : 'مشتری اجاره ندارید'}</span>
          <button type="button" className="btn btn-g" onClick={() => setKind('all')} style={{ marginTop: 10 }}>نمایش همه مشتری‌ها</button>
        </div>
      )}

      <div style={{ flex: 1, display: 'flex', flexWrap: 'wrap' }}>
        {showList && <section aria-label="فهرست مشتری‌ها" className="col cl-list" style={{ flex: '1 1 340px', minWidth: 0, borderLeft: '1px solid var(--line)', padding: '12px 10px 24px', gap: 2 }}>
          {list.slice(0, shown).map((c) => <ClientRow key={c.id} c={c} on={!narrow && c.id === cur?.id} onPick={pick} />)}
        </section>}

        {cur && showProfile && (
          <section key={cur.id} aria-label="پروفایل مشتری" className="col enter" style={{ flex: '999 1 520px', minWidth: 0, padding: '24px 30px 36px', gap: 24 }}>
            {/* گوشی و آیپد عمودی: مثل پروندهٔ فایل، برگشت با ویرایش و حذف در یک ردیف؛ تماس و پیامک کنار نام می‌مانند */}
            {narrow && (
              <div className="rw np" style={{ gap: 10 }}>
                <BackButton fallback="/clients" />
                <span className="sp" />
                <button
                  type="button"
                  className="ib ghost"
                  aria-label={`حذف ${cur.name}`}
                  onClick={() => void archiveCur()}
                >
                  <Icon name="trash" />
                </button>
                <Link viewTransition className="btn btn-s" to={`/clients/${cur.id}/edit`}><Icon name="edit" size="s" />ویرایش</Link>
              </div>
            )}
            <div className="rw" style={{ flexWrap: 'wrap', gap: 14 }}>
              <span className="av on" style={{ width: 56, height: 56, fontSize: 20 }}>{initial(cur.name)}</span>
              <div className="col" style={{ flex: '1 1 220px' }}>
                <h2 style={{ margin: 0, fontSize: 24, fontWeight: 700, lineHeight: 1.45 }}>{cur.name}</h2>
                <span className="mute sm">{needSummary(cur)}</span>
              </div>
              <CallLink className="ib" phone={cur.phone} label={`تماس با ${cur.name}`}><Icon name="phone" /></CallLink>
              <a className="ib" href={`sms:${cur.phone}`} aria-label={`پیامک به ${cur.name}`}><Icon name="msg" /></a>
              {/* بازدید کار خود مشتری است، کنار تماس و پیامک؛ نه سرِ فهرست فایل‌ها */}
              {!basic && <button type="button" className="btn btn-s" onClick={() => setVisitFor(cur.id)} style={{ height: 44, padding: '0 14px' }}><Icon name="cal" size="s" />ثبت بازدید</button>}
              {!narrow && (
                <>
                  <Link viewTransition className="ib" to={`/clients/${cur.id}/edit`} aria-label={`ویرایش ${cur.name}`}><Icon name="edit" /></Link>
                  <button
                    type="button"
                    className="ib ghost"
                    // حذف دور از تماس و ویرایش، تا روی گوشی با آن‌ها اشتباه زده نشود
                    style={{ marginInlineStart: 'auto' }}
                    aria-label={`حذف ${cur.name}`}
                    onClick={() => void archiveCur()}
                  >
                    <Icon name="trash" />
                  </button>
                </>
              )}
              {confirmDialog}
            </div>

            <section aria-labelledby="nd" className="col" style={{ gap: 10 }}>
              <h3 id="nd" className="t3">دنبال چه می‌گردد</h3>
              <div className="facts" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }}>
                <div><small>معامله</small><b>{needDeal[cur.need.deal]}</b></div>
                <div><small>محله‌ها</small><b style={{ fontSize: 15 }}>{requestedNeighborhoods(cur.need).join('، ') || (cur.need.locations?.length ? 'روی نقشه' : 'فرقی ندارد')}</b></div>
                <div><small>متراژ</small><b>{areaText(cur)}</b></div>
                <div><small>بودجه</small><b style={{ fontSize: cur.need.rentMax ? 15 : undefined }}>{budgetText(cur)}</b></div>
              </div>
            </section>

            {cur.notes && (
              <section aria-labelledby="nt" className="soft col" style={{ padding: '14px 16px', gap: 4 }}>
                <h3 id="nt" className="t3 rw" style={{ gap: 6 }}><Icon name="lock" size="s" />یادداشت دفتر</h3>
                <p className="sm" style={{ margin: 0, lineHeight: 1.9, color: 'var(--ink2)', whiteSpace: 'pre-wrap' }}>{cur.notes}</p>
              </section>
            )}

            {!basic && <section aria-labelledby="mf" className="col" style={{ gap: 10 }}>
              <h3 id="mf" className="t3">فایل‌های مناسب</h3>
              {matches.length === 0 && <p className="mute">فعلاً فایلی با این نیاز جور نیست. با ثبت فایل تازه خبرتان می‌کنیم.</p>}
              {matches.map((m) => {
                const on = !!picked[pk(m.listing.id)];
                return (
                  <div key={m.listing.id} className={`row ${on ? 'sel' : ''}`} style={{ border: '1px solid var(--line)' }}>
                    <CheckBox checked={on} size={26} label="افزودن به نمایش" onChange={(v) => setPicked((p) => ({ ...p, [pk(m.listing.id)]: v }))} />
                    <Cover kind={m.listing.kind} src={coverUrl(thumbs, m.listing.id)} style={{ flex: '0 0 76px', height: 58, borderRadius: 10 }} />
                    <Link viewTransition to={`/files/${m.listing.id}`} className="col sp" style={{ minWidth: 0, gap: 2, lineHeight: 1.5 }}>
                      <span className="rw" style={{ gap: 8 }}><Plaque value={m.listing.plaque} deal={m.listing.deal} size="s" /><span className="sb fl-t" style={{ minWidth: 0 }}>{listingTitle(m.listing)}</span></span>
                      <span className="xs mute">{m.listing.neighborhood ? `${m.listing.neighborhood} · ` : ''}{describeMatch(m)}</span>
                    </Link>
                    <span className="num" style={{ fontSize: 20, fontWeight: 300, color: 'var(--pri-text)' }}>{toFaDigits(m.score)}٪</span>
                  </div>
                );
              })}
              {matches.length > 0 && (
                <div className={`deep rw cl-showbar${pickedIds.length ? ' on' : ''}`} style={{ gap: 12, padding: '12px 14px', borderRadius: 16, marginTop: 4 }}>
                  <Icon name="show" className="" />
                  <span className="sp">{pickedIds.length ? `${toFaDigits(pickedIds.length)} فایل برای نمایش به ${cur.name} آماده است` : 'فایل‌هایی را که می‌خواهید نشان دهید تیک بزنید'}</span>
                  <Link viewTransition className="btn" to={`/show?f=${(pickedIds.length ? pickedIds : matches.map((m) => m.listing.id)).join(',')}`} style={{ background: 'var(--deep-ink)', color: 'var(--deep)', height: 42 }}>{pickedIds.length ? `نمایش ${toFaDigits(pickedIds.length)} فایل` : 'نمایش همه'}</Link>
                </div>
              )}
            </section>}
          </section>
        )}
      </div>
      {!basic && visitFor && <VisitDialog preset={{ clientId: visitFor, listingId: pickedIds[0] }} onClose={() => setVisitFor(null)} />}
    </>
  );
}

const ClientRow = memo(function ClientRow({ c, on, onPick }: { c: Client; on: boolean; onPick: (id: string) => void }) {
  return (
    <button type="button" aria-pressed={on} className={`row hov ${on ? 'sel' : ''}`} onClick={() => onPick(c.id)}
      style={{ border: 0, background: 'transparent', textAlign: 'right', width: '100%' }}>
      <span className={`av ${on ? 'on' : ''}`}>{initial(c.name)}</span>
      <span className="col sp" style={{ minWidth: 0, lineHeight: 1.5 }}>
        <span className="sb">{c.name}</span>
        <span className="xs mute" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{needSummary(c)}</span>
      </span>
      {c.waitingForNews && <span className="dot" style={{ background: 'var(--brass)' }} aria-label="منتظر خبر" />}
    </button>
  );
});
