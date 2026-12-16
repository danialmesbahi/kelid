import { OfficeLink } from '../ui';
import { type FormEvent, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { AttachPicker, FileChips, Icon, readFiles } from '@kelid/ui';
import { toFaDigits } from '@kelid/core';
import type { AdminApi, TicketDetail, TicketStatus, TicketTopic } from '../api';
import { useAuth } from '../auth';
import { DetailLoading, LoadState } from '../Loading';
import { ago, BackButton, errorText, Phone, toListTop, useEnter, useLoad, useToast } from '../ui';

const TOPIC: Record<TicketTopic, { label: string; tone: '' | 'ok' | 'warn' }> = {
  problem: { label: 'مشکل', tone: 'warn' },
  question: { label: 'سؤال', tone: '' },
  billing: { label: 'اشتراک', tone: 'ok' },
  idea: { label: 'پیشنهاد', tone: '' },
};
const STATUS: Record<TicketStatus, { label: string; tone: '' | 'ok' | 'warn' }> = {
  open: { label: 'منتظر پاسخ ما', tone: 'warn' },
  answered: { label: 'پاسخ داده شد', tone: 'ok' },
  closed: { label: 'بسته', tone: '' },
};
const PLATFORM: Record<string, string> = { web: 'مرورگر', pwa: 'گوشی', desktop: 'ویندوز', '': 'نامعلوم' };
const TABS: Array<{ value: TicketStatus; label: string }> = [
  { value: 'open', label: 'باز' },
  { value: 'answered', label: 'پاسخ داده‌شده' },
  { value: 'closed', label: 'بسته' },
];

function Empty({ icon, text }: { icon: 'msg' | 'check' | 'warn'; text: string }) {
  return (
    <div className="card vendor-empty">
      <Icon name={icon} size="l" />
      <span>{text}</span>
    </div>
  );
}

/** صف تیکت‌های پشتیبانی، زنده؛ باز‌ها از قدیمی‌ترین تا کسی بیشتر منتظر نماند. */
export function Tickets() {
  const [params, setParams] = useSearchParams();
  const tools = useRef<HTMLDivElement>(null);
  const status = TABS.find((t) => t.value === params.get('s'))?.value ?? 'open';
  const stats = useLoad('stats', (a, t) => a.stats(t));
  const list = useLoad(`tickets:${status}`, (a, t) => a.tickets(t, status), undefined, true);
  const enter = useEnter(`tickets:${status}`);

  return (
    <>
      <header className="hd">
        <div className="col" style={{ gap: 4 }}>
          <span className="eb">ارتباط با دفترها</span>
          <h1 className="t1">پشتیبانی</h1>
          <span className="mute sm vendor-sub">پیام‌های دفترها به ترتیب زمان انتظار نمایش داده می‌شوند. کاربر پاسخ را در برنامه می‌بیند.</span>
        </div>
      </header>
      <div className="bd">
        <div className="vendor-tools" ref={tools}>
          <div className="seg" role="tablist" aria-label="وضعیت">
            {TABS.map((t) => (
              <button
                key={t.value}
                type="button"
                role="tab"
                aria-selected={status === t.value}
                onClick={() => (
                  toListTop(tools.current),
                  setParams((p) => (t.value === 'open' ? p.delete('s') : p.set('s', t.value), p), { replace: true, preventScrollReset: true })
                )}
              >
                {t.label}
                {t.value === 'open' && stats.data?.openTickets ? ` (${toFaDigits(stats.data.openTickets)})` : ''}
              </button>
            ))}
          </div>
        </div>
        {!list.data ? (
          <LoadState load={list} kind="tickets" />
        ) : !list.data.length ? (
          <Empty icon={status === 'open' ? 'check' : 'msg'} text={status === 'open' ? 'تیکتی منتظر پاسخ نیست.' : 'تیکتی در این بخش نیست.'} />
        ) : (
          <div className={`card ${enter}${list.stale ? ' vendor-stale' : ''}`} aria-busy={list.pending} inert={list.stale}>
            {list.data.map((t) => (
              <Link key={`${t.office.id}/${t.id}`} to={`/tickets/${t.office.id}/${t.id}`} viewTransition className="vendor-fb vendor-tk-row">
                <div className="vendor-meta">
                  <span className={`tag ${TOPIC[t.topic].tone}`}>{TOPIC[t.topic].label}</span>
                  <span className="b sm">{t.office.name}</span>
                  {t.office.pilot && <span className="vendor-pilot">بتا</span>}
                  <span className="sm mute">
                    {t.user.name}، <Phone value={t.user.phone} />
                  </span>
                  <span className="sp" />
                  <span className="xs mute">{ago(t.updatedAt)}</span>
                </div>
                <span className="b">{t.subject}</span>
                <span className="sm mute vendor-tk-last">
                  {t.last.from === 'support' ? 'ما: ' : ''}
                  {t.last.body}
                </span>
                <span className="xs mute">{toFaDigits(t.messages)} پیام</span>
              </Link>
            ))}
          </div>
        )}
      </div>
    </>
  );
}

/** یک تیکت: رشته پیام‌ها، پاسخ و تغییر وضعیت. با هر تغییر همان دفتر بی‌صدا تازه می‌شود. */
export function TicketPage() {
  const { office = '', id = '' } = useParams();
  const { call } = useAuth();
  const toast = useToast();
  const detail = useLoad(`ticket:${office}/${id}`, (a, t) => a.ticket(t, office, id), office);
  const enter = useEnter(`ticket:${office}/${id}`, 'enter');
  const [draft, setDraft] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);

  const run = async (fn: (a: AdminApi, t: string) => Promise<TicketDetail>, done?: string) => {
    setBusy(true);
    try {
      detail.set(await call(fn));
      if (done) toast(done);
      return true;
    } catch (e) {
      toast(errorText(e), { bad: true });
      return false;
    } finally {
      setBusy(false);
    }
  };

  const send = async (e?: FormEvent) => {
    e?.preventDefault();
    const body = draft.trim();
    if (!body || busy) return;
    if (await run(async (a, t) => a.replyTicket(t, office, id, body, await readFiles(files)), 'پاسخ فرستاده شد.')) {
      setDraft('');
      setFiles([]);
    }
  };

  const back = <BackButton fallback="/tickets" />;

  if (!detail.data) return <DetailLoading load={detail} kind="ticket" back={back} />;

  const { ticket: t, messages } = detail.data;
  return (
    <>
      <header className="hd vendor-ohd">
        <div className="col sp vendor-hd-main" style={{ gap: 6, minWidth: 0 }}>
          {back}
          <span className="rw" style={{ gap: 12, flexWrap: 'wrap' }}>
            <h1 className="t1" style={{ overflowWrap: 'anywhere' }}>
              {t.subject}
            </h1>
            <span className={`tag ${STATUS[t.status].tone}`}>{STATUS[t.status].label}</span>
          </span>
          <span className="sm mute vendor-facts-line">
            <span className={`tag ${TOPIC[t.topic].tone}`}>{TOPIC[t.topic].label}</span>
            <OfficeLink to={`/offices/${t.office.id}`} className="b">
              {t.office.name}
            </OfficeLink>
            <span>
              {t.user.name}، <Phone value={t.user.phone} />
            </span>
            <span>
              صفحه <bdi dir="ltr">{t.page || '/'}</bdi> · {PLATFORM[t.platform] ?? t.platform}
              {t.appVersion && ` · نسخه ${toFaDigits(t.appVersion)}`}
            </span>
          </span>
        </div>
        {t.status === 'closed' ? (
          <button
            type="button"
            className="btn btn-s"
            disabled={busy}
            onClick={() => void run((a, tk) => a.setTicketStatus(tk, office, id, 'open'), 'تیکت دوباره باز شد.')}
          >
            <Icon name="msg" size="s" />
            باز کردن دوباره
          </button>
        ) : (
          <button
            type="button"
            className="btn btn-s"
            disabled={busy}
            onClick={() => void run((a, tk) => a.setTicketStatus(tk, office, id, 'closed'), 'تیکت بسته شد.')}
          >
            <Icon name="check" size="s" />
            بستن تیکت
          </button>
        )}
      </header>
      <div className={`bd ${enter}`} style={{ maxWidth: 860 }}>
        <ol className="vendor-thread" aria-label="پیام‌ها">
          {messages.map((m) => (
            <li key={m.id} className={m.from === 'support' ? 'vendor-msg us' : 'vendor-msg'}>
              <span className="xs b">{m.from === 'support' ? `پشتیبانی · ${m.author}` : m.author}</span>
              <p className="vendor-fb-body" style={{ margin: 0 }}>
                {m.body}
              </p>
              <FileChips files={m.files} open={(f) => call((a, tk) => a.ticketFile(tk, office, id, f.id))} />
              <span className="xs mute">{ago(m.createdAt)}</span>
            </li>
          ))}
        </ol>
        <form className="card vendor-reply" aria-busy={busy} onSubmit={(e) => void send(e)}>
          <textarea
            className="fld"
            rows={4}
            maxLength={4000}
            readOnly={busy}
            aria-label="پاسخ به کاربر"
            placeholder="پاسخ به کاربر… (Ctrl+Enter می‌فرستد)"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void send(e);
            }}
            style={{ lineHeight: 1.9, resize: 'vertical' }}
          />
          <div inert={busy}>
            <AttachPicker files={files} onChange={setFiles} onError={(text) => toast(text, { bad: true })} />
          </div>
          <div className="rw vendor-reply-ft">
            <span className="xs mute sp">کاربر پاسخ را در بخش «پشتیبانی» برنامه می‌بیند و کنارش نشان می‌خورد.</span>
            <button type="submit" className="btn btn-p" disabled={busy || !draft.trim()}>
              <Icon name="send" size="s" />
              فرستادن پاسخ
            </button>
          </div>
        </form>
      </div>
    </>
  );
}
