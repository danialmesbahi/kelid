import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '@kelid/ui';
import { toFaDigits, type Plan } from '@kelid/core';
import type { Team } from '../auth/api';
import { useAuth } from '../auth/AuthContext';
import { formatPhone } from '../auth/phone';

interface Person {
  key: string;
  name: string;
  phone: string;
  invite: boolean;
  seen: number;
}

/**
 * پلن کوچک‌تر از نفرات دفتر: همین‌جا نفرات اضافه را با یک دکمه برمی‌داریم، نه اینکه مدیر برود در تنظیمات دنبالشان بگردد.
 * پیش‌فرض: اول دعوت‌های قبول‌نشده، بعد کم‌کارترین همکاران (آخرین ورود قدیمی‌تر).
 */
export function TrimDialog({ plan, onClose, onDone }: { plan: Plan; onClose: () => void; onDone: (removed: number) => void }) {
  const { session, api, withToken } = useAuth();
  const [team, setTeam] = useState<Team | null>(null);
  const [failed, setFailed] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const limit = plan.extra?.max ?? plan.seats;
  const me = session?.user.id;

  useEffect(() => {
    if (!api) return;
    let live = true;
    withToken((t) => api.team(t)).then(
      (t) => live && setTeam(t),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [api, withToken]);

  const people: Person[] = team
    ? [
        ...team.invites.map((i) => ({ key: `i:${i.phone}`, name: i.name, phone: i.phone, invite: true, seen: 0 })),
        ...team.members
          .filter((m) => m.id !== me)
          .map((m) => ({ key: `m:${m.id}`, name: m.name, phone: m.phone, invite: false, seen: m.lastSeenAt ? Date.parse(m.lastSeenAt) : 0 }))
          .sort((a, b) => a.seen - b.seen),
      ]
    : [];
  const total = team ? team.members.length + team.invites.length : 0;
  const need = Math.max(0, total - limit);

  // انتخاب پیش‌فرض یک بار، وقتی فهرست رسید
  useEffect(() => {
    if (!team) return;
    setPicked(new Set(people.slice(0, need).map((p) => p.key)));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- فقط با رسیدن فهرست
  }, [team]);

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    boxRef.current?.focus();
    return () => prev?.focus();
  }, []);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && !busy) onClose();
  };

  const toggle = (key: string, on: boolean) =>
    setPicked((s) => {
      const n = new Set(s);
      if (on) n.add(key);
      else n.delete(key);
      return n;
    });

  const run = async () => {
    if (!api || !team || picked.size < need) return;
    setBusy(true);
    let done = 0;
    try {
      for (const p of people) {
        if (!picked.has(p.key)) continue;
        await withToken((t) => (p.invite ? api.cancelInvite(t, p.phone) : api.removeMember(t, p.key.slice(2))));
        done++;
      }
      onDone(done);
    } catch {
      setBusy(false);
      setFailed(true);
      if (done) onDone(done);
    }
  };

  return createPortal(
    <div className="overlay ld-ov" onMouseDown={() => !busy && onClose()}>
      <div
        ref={boxRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tr-title"
        className="ld tr pop"
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={onKeyDown}
      >
        <span className="ld-ic" aria-hidden="true">
          <Icon name="users" size="l" />
        </span>
        <h2 id="tr-title" className="t2">
          {team ? `برای پلن «${plan.name}» ${toFaDigits(need)} نفر را بردارید` : `پلن «${plan.name}»`}
        </h2>
        <p className="ld-p">
          این پلن {limit > 1 ? `تا ${toFaDigits(limit)} نفر` : 'فقط یک نفر'} جا دارد. دستگاه‌های کسانی که برمی‌دارید خارج می‌شوند؛ فایل‌ها و مشتری‌هایی که ثبت کرده‌اند در دفتر می‌ماند.
        </p>
        {failed && <p className="xs pl-why">کار تمام نشد؛ اینترنت را بررسی کنید و دوباره امتحان کنید.</p>}
        <div className="col tr-list">
          {!team && !failed && <span className="sm mute">در حال آوردن فهرست همکاران…</span>}
          {people.map((p) => (
            <label key={p.key} className="chk tr-row">
              <input type="checkbox" checked={picked.has(p.key)} disabled={busy} onChange={(e) => toggle(p.key, e.target.checked)} />
              <span className="col" style={{ gap: 0, minWidth: 0, flex: 1 }}>
                <span className="tr-name">{p.name || toFaDigits(formatPhone(p.phone))}</span>
                <span className="xs mute">{p.invite ? 'دعوت‌شده، هنوز نیامده' : toFaDigits(formatPhone(p.phone))}</span>
              </span>
            </label>
          ))}
        </div>
        <div className="ld-act">
          <button type="button" className="btn btn-s btn-lg" disabled={busy} onClick={onClose}>
            انصراف
          </button>
          <button type="button" className="btn btn-p btn-lg" disabled={!team || busy || picked.size < need} onClick={() => void run()}>
            {busy ? 'در حال برداشتن…' : picked.size < need ? `${toFaDigits(need - picked.size)} نفر دیگر انتخاب کنید` : `برداشتن ${toFaDigits(picked.size)} نفر`}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
