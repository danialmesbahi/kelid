import { useFileOnly } from '../billing/LicenseUi';
import { useWrite } from '../layout/useWrite';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { featureIcon, Icon, Plaque, Segmented } from '@kelid/ui';
import { listingFacts, listingPlace, dealLabel, formatToman, fullDepositOf, headlinePrice, listingTitle, matchListing, secondaryPrice, toFaDigits, type Listing } from '@kelid/core';
import { usePrefsContext } from '../App';
import { ListingFolders } from '../layout/ListingFolders';
import { useMyId } from '../layout/Visibility';
import { useMember } from '../auth/AuthContext';
import { useQuery, useStore } from '../data';
import { PageSkeleton, SectionSkeleton } from '../layout/PageSkeleton';
import { useToast } from '../layout/Toasts';
import { useConfirm } from '../layout/ConfirmDialog';
import { CallLink } from '../layout/CallLink';
import { VisitDialog } from '../visits/VisitDialog';
import { statusOptions } from './ListingForm';
import { PhotoGallery } from '../photos/Gallery';
import { cachedListing, dealsQuery } from '../queries';
import { NewDealDialog } from '../deals/NewDeal';
import { ShareDialog } from '../share/ShareDialog';
import '../deals/deals.css';
import { useGoBack } from '../layout/useGoBack';
import { BackButton } from '../layout/BackButton';
import { usePhone } from '../layout/usePhone';
import { amountText, onlyAmount } from '../layout/Field';

export function FileDetailPage() {
  const { id = '' } = useParams();
  const [showPhone, setShowPhone] = useState(false);
  const { ownerPhones } = useMember();
  const [visitOpen, setVisitOpen] = useState(false);
  const [dealOpen, setDealOpen] = useState(false);
  const [folderOpen, setFolderOpen] = useState(false);
  const me = useMyId();
  const folders = useQuery('folders', (s) => s.listFolders())?.filter((f) => f.createdBy === me);
  const [shareOpen, setShareOpen] = useState(false);
  const store = useStore();
  const toast = useToast();
  const write = useWrite();
  const [confirm, confirmDialog] = useConfirm();
  const goBack = useGoBack();
  const phone = usePhone();
  const { officeName, city: officeCity } = usePrefsContext();
  const basic = useFileOnly();
  const data = useQuery(`file:${id}`, async (s) => ({ l: await s.getListing(id), clients: await s.listClients() }), () => cachedListing(id));

  if (!data) return <PageSkeleton kind="detail" />;
  const l = data.l;
  if (!l) {
    return (
      <div className="bd" style={{ paddingTop: 40 }}>
        <h1 className="t1">این فایل پیدا نشد</h1>
        <Link viewTransition className="lnk" to="/files">بازگشت به فایل‌ها</Link>
      </div>
    );
  }

  const facts = listingFacts(l, true);
  const matches = basic ? [] : data.clients
    .map((c) => ({ c, m: matchListing(l, c.need) }))
    .filter((x) => x.m.score >= 60)
    .sort((a, b) => b.m.score - a.m.score);

  return (
    <div className="bd" style={{ paddingTop: 22 }}>
      <div className="rw np fd-bar" style={{ gap: 10 }}>
        {/* برگشت به همان صفحه‌ای که فایل از آن باز شد (امروز، مشتری، تقویم…)، نه همیشه فهرست فایل‌ها؛ با نشانی مستقیم برگشتی نیست. */}
        <BackButton fallback="/files" />
        <span className="sp" />
        <button
          type="button"
          className="ib ghost"
          aria-label="حذف فایل"
          onClick={async () => {
            if (!(await confirm({ title: 'این فایل حذف شود؟', text: `فایل ${listingTitle(l)} از فهرست فایل‌ها برداشته و بایگانی می‌شود.`, yes: 'بله، حذف شود', danger: true }))) return;
            if (!(await write(() => store.archiveListing(l.id)))) return;
            goBack('/files');
            toast(`فایل ${listingTitle(l)} بایگانی شد`, { label: 'برگرداندن', run: () => void write(() => store.restoreListing(l.id)) });
          }}
        >
          <Icon name="trash" />
        </button>
        {confirmDialog}
        {/* چاپ برگهٔ فایل کار کامپیوتر است؛ روی گوشی فقط جا می‌گرفت */}
        {!phone && <button type="button" className="ib ghost" aria-label="چاپ برگه فایل" onClick={() => window.print()}><Icon name="print" /></button>}
        <Link viewTransition className="btn btn-s" to={`/files/${l.id}/edit`}><Icon name="edit" size="s" />ویرایش</Link>
        {!phone && (
          <>
            {/* پنجرهٔ باریک (کمترین اندازهٔ برنامه): این دو فقط آیکون می‌شوند تا ردیف نشکند و «نمایش به مشتری» تنها به خط بعد نیفتد */}
            <button type="button" className="btn btn-s" aria-label="ارسال برای مشتری" title="ارسال برای مشتری" onClick={() => setShareOpen(true)}><Icon name="send" size="s" /><span className="fd-opt">ارسال برای مشتری</span></button>
            {!basic && <button type="button" className="btn btn-s" aria-label="ثبت بازدید" title="ثبت بازدید" onClick={() => setVisitOpen(true)}><Icon name="cal" size="s" /><span className="fd-opt">ثبت بازدید</span></button>}
            <Link viewTransition className="btn btn-p" to={`/show?f=${l.id}`}><Icon name="show" size="s" />نمایش به مشتری</Link>
          </>
        )}
      </div>

      <div className="rw" style={{ flexWrap: 'wrap', gap: 18 }}>
        <span style={{ viewTransitionName: `plaque-${l.id}` }}><Plaque value={l.plaque} deal={l.deal} size="l" /></span>
        <div className="col fd-title" style={{ gap: 2 }}>
          <div className="rw" style={{ gap: 8 }}>
            <h1 className="t1">{listingTitle(l)}</h1>
            <button className="ib ghost np" aria-label="پوشه‌های این فایل" title="پوشه‌های این فایل" aria-haspopup="dialog"
              disabled={!folders} onClick={() => setFolderOpen(true)}>
              <Icon name="folder" className={folders?.some((f) => f.listingIds.includes(l.id)) ? 'in-folder' : ''} />
            </button>
          </div>
          {folderOpen && folders && (
            <ListingFolders key={l.id} folders={folders} listings={[l]} file={l} onClose={() => setFolderOpen(false)} />
          )}
          <span className="mute rw" style={{ flexWrap: 'wrap', gap: '6px 14px' }}>
            <span className="rw" style={{ gap: 6 }}><Icon name="pin" size="s" />{listingPlace(l)}{l.city && l.city !== officeCity ? `، ${l.city}` : ''}</span>
            <span>{dealLabel[l.deal]}</span>
          </span>
        </div>
        <span className="fd-status">
        <Segmented
          label="وضعیت فایل"
          value={l.status}
          options={statusOptions(l.deal, l.status)}
          onChange={async (status) => {
            const prev = l.status;
            if (status === prev) return;
            if (!(await write(() => store.updateListing(l.id, { status })))) return;
            const label = statusOptions(l.deal, status).find((o) => o.value === status)?.label ?? '';
            toast(`وضعیت فایل: ${label}`, { label: 'برگرداندن', run: () => void write(() => store.updateListing(l.id, { status: prev })) });
          }}
        />
        </span>
        {!basic && !phone && (
          // پنجره روی همین فایل باز می‌شود؛ انصراف آدم را به صفحهٔ قراردادها پرت نمی‌کند (خواستهٔ مهدی: پنجره به جای رفتن به صفحه)
          <button type="button" className="btn btn-s" onClick={() => setDealOpen(true)}>
            <Icon name="deal" size="s" />
            شروع معامله
          </button>
        )}
      </div>

      {/* گوشی: یک دکمهٔ اصلی پهن و سه کار دیگر کنار هم، به جای چند ردیف دکمهٔ درهم */}
      {phone && (
        <div className="fd-acts np">
          <Link viewTransition className="btn btn-p btn-lg fd-show" to={`/show?f=${l.id}`}><Icon name="show" size="s" />نمایش به مشتری</Link>
          <button type="button" className="fd-act" aria-label="ارسال برای مشتری" onClick={() => setShareOpen(true)}><Icon name="send" />ارسال فایل</button>
          {!basic && <button type="button" className="fd-act" onClick={() => setVisitOpen(true)}><Icon name="cal" />ثبت بازدید</button>}
          {!basic && <Link viewTransition className="fd-act" to={`/deals?new=${l.id}`}><Icon name="deal" />شروع معامله</Link>}
        </div>
      )}

      {/* بدون عکس، جای خالی و «عکس‌ها را اینجا بکشید» روی برگهٔ چاپی معنایی ندارد. */}
      <div className={l.photoCount ? undefined : 'np'}><PhotoGallery listing={l} /></div>

      {/* هر بار که پرونده باز می‌شود، جزئیات پشت عکسِ در حال پرواز آرام بالا می‌آیند */}
      <div className="arrive" style={{ display: 'flex', flexWrap: 'wrap', gap: 28, alignItems: 'flex-start' }}>
        <div className="col" style={{ flex: '3 1 480px', minWidth: 0, gap: 28 }}>
          <section aria-labelledby="fx" className="col" style={{ gap: 12 }}>
            <h2 id="fx" className="t2">مشخصات</h2>
            {/* فقط مشخصاتی که این نوع ملک دارد؛ زمین طبقه و سال ساخت ندارد. */}
            <div className="facts fd-specs">
              {facts.map(([k, v]) => <div key={k}><small>{k}</small><b>{v}</b></div>)}
            </div>
          </section>
          {l.features.length > 0 && (
            <section aria-labelledby="am" className="col" style={{ gap: 12 }}>
              <h2 id="am" className="t2">امکانات</h2>
              <ul className="fd-am">
                {l.features.map((f) => (
                  <li key={f} className="rw" style={{ gap: 10 }}><Icon name={featureIcon(f) ?? 'check'} className="amenity-icon" />{f}</li>
                ))}
              </ul>
            </section>
          )}
          <section aria-labelledby="ab" className={l.description ? 'col' : 'col np'} style={{ gap: 10 }}>
            <h2 id="ab" className="t2">درباره این ملک</h2>
            <p className="mute" style={{ margin: 0, fontSize: 16, lineHeight: 2 }}>{l.description ?? 'توضیحی ثبت نشده. نورگیری، وضعیت ساختمان و دسترسی‌ها را اینجا بنویسید.'}</p>
          </section>
        </div>

        {/* ستون کناری هم مثل ستون اصلی: تیتر بیرون، جعبه زیرش؛ تا لبه‌ها در هر عرضی هم‌تراز بمانند. */}
        <div className="col" style={{ flex: '2 1 330px', minWidth: 0, gap: 28 }}>
          <section aria-labelledby="pr" className="col" style={{ gap: 12 }}>
            <h2 id="pr" className="t2">{l.deal === 'sale' ? 'قیمت کل' : l.deal === 'rent' ? 'ودیعه و اجاره' : 'رهن کامل'}</h2>
            <div className="card fd-box col" style={{ gap: 4 }}>
              {/* قیمت و توضیحش در یک ردیف، تا جعبه هم‌قد جدول «مشخصات» بماند */}
              <div className="rw" style={{ flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', gap: '0 14px' }}>
                <span className="big">{headlinePrice(l)}</span>
                <span className="mute">{secondaryPrice(l)}{l.negotiable ? ' · قابل مذاکره' : ''}{l.convertRate && l.deal === 'full' && l.price.deposit ? ` · قابل تبدیل: یا ${convertText(l.price.deposit, l.convertRate)}` : ''}</span>
              </div>
              {l.convertRate && l.deal === 'full' ? <ConvertCalc key={`${l.price.deposit}-${l.price.monthlyRent}-${l.convertRate}`} l={l} rate={l.convertRate} /> : null}
            </div>
          </section>

          <section aria-labelledby="ow" className="col np" style={{ gap: 12 }}>
            <div className="rw" style={{ justifyContent: 'space-between' }}>
              <h2 id="ow" className="t2">مالک</h2>
              <span className="rw xs" style={{ gap: 6, color: 'var(--brass)' }}><Icon name="lock" size="s" />فقط برای دفتر</span>
            </div>
            <div className="deep fd-box col" style={{ gap: 12 }}>
              <span style={{ fontSize: 18, fontWeight: 700 }}>{l.owner.name}</span>
              {l.owner.phone ? (
                <div className="rw" style={{ gap: 8 }}>
                  <CallLink className="btn sp" phone={l.owner.phone} style={{ background: 'var(--deep-ink)', color: 'var(--deep)' }}><Icon name="phone" size="s" />تماس</CallLink>
                  <button type="button" className="btn sp" onClick={() => setShowPhone((v) => !v)} style={{ borderColor: 'var(--deep-line)', background: 'transparent', color: 'var(--deep-ink)', direction: 'ltr' }}>
                    {showPhone ? toFaDigits(l.owner.phone) : 'نمایش شماره'}
                  </button>
                </div>
              ) : (
                <span className="rw sm" style={{ gap: 8, color: 'var(--deep-mute)', lineHeight: 1.8 }}>
                  <Icon name={ownerPhones ? 'phone' : 'lock'} size="s" />
                  {ownerPhones ? 'شماره‌ای ثبت نشده است.' : 'شماره مالک را مدیر دفتر دارد؛ برای تماس با او هماهنگ کنید.'}
                </span>
              )}
            </div>
          </section>

          {matches.length > 0 && (
            <section aria-labelledby="mc" className="col np" style={{ gap: 12 }}>
              <h2 id="mc" className="t2">مشتری‌های مناسب</h2>
              <div className="card fd-box col" style={{ padding: 8, gap: 2 }}>
                {matches.map(({ c, m }) => (
                  <Link key={c.id} viewTransition className="row hov" to={`/clients?c=${c.id}`} style={{ padding: 8 }}>
                    <span className="av">{c.name.replace(/^(آقای|خانم|خانوادهٔ?)\s*/, '').charAt(0)}</span>
                    <span className="col sp" style={{ lineHeight: 1.5 }}><span className="sb">{c.name}</span><span className="xs mute">{m.reasons.join('، ')} جور است</span></span>
                    <span className="num b lnk">{toFaDigits(m.score)}٪</span>
                  </Link>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
      {!basic && visitOpen && <VisitDialog preset={{ listingId: l.id }} onClose={() => setVisitOpen(false)} />}
      {shareOpen && <ShareDialog listing={l} office={officeName} officeCity={officeCity} onClose={() => setShareOpen(false)} />}
      {!basic && dealOpen && <StartDeal listingId={l.id} onClose={() => setDealOpen(false)} />}
    </div>
  );
}

/** ماشین‌حساب تبدیل: رهن یا اجاره را عوض کنید، دیگری با نرخ فایل خودش حساب می‌شود. قیمت ثبت‌شدهٔ فایل دست نمی‌خورد. */
/** نمونهٔ تبدیل رهن کامل: نصف رهن (گرد به ۱۰۰ میلیون) و اجارهٔ معادل بقیه. */
function convertExample(full: number, rate: number): { deposit: number; rent: number } {
  const PER = 100_000_000;
  const round = Math.round(full / 2 / PER) * PER;
  const deposit = round > 0 && round < full ? round : Math.round(full / 2);
  return { deposit, rent: Math.round(((full - deposit) * rate) / PER) };
}

function convertText(full: number, rate: number): string {
  const e = convertExample(full, rate);
  return `${formatToman(e.deposit)} رهن + ${formatToman(e.rent)} اجاره`;
}

function ConvertCalc({ l, rate }: { l: Listing; rate: number }) {
  const PER = 100_000_000;
  const full = fullDepositOf(l.price.deposit ?? 0, l.deal === 'rent' ? (l.price.monthlyRent ?? 0) : 0, rate);
  // از اول یک حالت تبدیل‌شده نشان می‌دهد تا مبلغ اجاره دیده شود
  const start = convertExample(full, rate);
  const [deposit, setDeposit] = useState(amountText(start.deposit) || '0');
  const [rent, setRent] = useState(amountText(start.rent) || '0');
  const num = (s: string) => Number(s.replace(/\D/g, '')) || 0;
  // هر کدام عوض شد، دیگری طوری حساب می‌شود که کل (معادل رهن کامل) ثابت بماند؛ منفی نمی‌شود.
  const onDeposit = (v: string) => {
    const d = Math.min(num(v), Math.floor(full));
    setDeposit(v === '' ? '' : amountText(d) || '0');
    setRent(amountText(Math.max(0, Math.round(((full - d) * rate) / PER))) || '0');
  };
  const onRent = (v: string) => {
    const r = Math.min(num(v), Math.floor((full * rate) / PER));
    setRent(v === '' ? '' : amountText(r) || '0');
    setDeposit(amountText(Math.max(0, Math.round(full - (r * PER) / rate))) || '0');
  };
  const field = (label: string, value: string, onChange: (v: string) => void) => (
    <label className="lbl" style={{ flex: '1 1 140px' }}>
      {label}
      <input className="fld num" inputMode="numeric" value={value} onChange={(e) => onChange(onlyAmount(e.target.value))} />
      <span className="hint">{num(value) ? `${formatToman(num(value))} تومان` : 'صفر'}</span>
    </label>
  );
  return (
    <div className="col np" style={{ gap: 10, marginTop: 14, paddingTop: 14, borderTop: '1px solid var(--line)' }}>
      <span className="sb">تبدیل رهن و اجاره</span>
      <div className="rw" style={{ gap: 12, flexWrap: 'wrap', alignItems: 'flex-start' }}>
        {field('رهن', deposit, onDeposit)}
        {field('اجاره ماهانه', rent, onRent)}
      </div>
      <span className="xs mute">معادل رهن کامل {formatToman(Math.round(full))} تومان؛ یکی را عوض کنید، دیگری خودش حساب می‌شود.</span>
    </div>
  );
}

/** شروع معامله از صفحهٔ فایل؛ بعد از ثبت، پروندهٔ معاملهٔ تازه در صفحهٔ قراردادها باز می‌شود. */
function StartDeal({ listingId, onClose }: { listingId: string; onClose: () => void }) {
  const data = useQuery(dealsQuery.key, dealsQuery.fn);
  const navigate = useNavigate();
  if (!data) return <SectionSkeleton kind="block" />;
  return <NewDealDialog data={data} listingId={listingId} onClose={onClose} onCreated={(id) => navigate(`/deals?d=${id}`, { viewTransition: true })} />;
}
