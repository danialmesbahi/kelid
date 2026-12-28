import { Skeleton } from '@kelid/ui';
import { useSlow } from '../data';
import './skeleton.css';

type Page = 'today' | 'folderContents' | 'folders' | 'files' | 'fileGrid' | 'fileCards' | 'clients' | 'profile' | 'detail' | 'form' | 'calendar' | 'reports' | 'deals' | 'plans';

function Rows({ count, kind }: { count: number; kind?: 'clients' | 'files' }) {
  return (
    <div className="sk-stack">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="rw sk-row">
          {kind === 'files' ? <Skeleton w="24%" h={76} r={12} /> : kind === 'clients' ? <Skeleton w={46} h={46} r={23} /> : <Skeleton w={32} h={32} />}
          <div className="sp sk-text">
            <Skeleton w={i % 2 ? '72%' : '56%'} h={15} />
            <Skeleton w={i % 2 ? '42%' : '62%'} h={11} />
            {kind === 'files' && <Skeleton w="38%" h={13} />}
          </div>
          <Skeleton w="16%" h={18} />
        </div>
      ))}
    </div>
  );
}

function Detail({ profile }: { profile?: boolean }) {
  return (
    <div className="card sk-stack sk-card">
      {profile ? <Skeleton w={62} h={62} r={31} /> : <Skeleton h="clamp(160px, 28vh, 320px)" r={14} />}
      <Skeleton w="55%" h={22} />
      <Skeleton w="35%" />
      <div className="sk-grid">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} h={46} />
        ))}
      </div>
      <Skeleton w="80%" />
      <Skeleton w="60%" />
    </div>
  );
}

function Content({ kind }: { kind: Page }) {
  switch (kind) {
    case 'folderContents':
      return (
        <div className="sk-stack">
          <Skeleton h={46} r={14} />
          <div className="folder-items">
            {[0, 1, 2, 3, 4, 5].map(i => <Skeleton key={i} h={144} r={18} />)}
          </div>
        </div>
      );
    case 'folders':
      return (
        <div className="sk-stack">
          <Skeleton w="min(300px, 100%)" h={42} />
          <Skeleton w="min(235px, 80%)" h={16} />
          <div className="folder-grid">
            {[0, 1, 2, 3].map(i => <Skeleton key={i} h={232} r={20} />)}
          </div>
        </div>
      );
    case 'fileGrid':
    case 'fileCards':
    case 'files':
    case 'clients':
      return (
        <>
          <div className="rw sk-filters">
            <Skeleton w="26%" h={38} />
            <Skeleton w="22%" h={38} />
            <Skeleton w="18%" h={38} />
          </div>
          <div className="sk-split sk-list">
            {kind === 'fileCards' || kind === 'fileGrid' ? (
              <div className={`fgrid sk-file-grid${kind === 'fileGrid' ? ' fgrid-small' : ''}`}>
                {[0, 1, 2, 3, 4, 5].map((key) => (
                  <div className="card sk-card sk-text" key={key}>
                    <Skeleton h="auto" r={16} />
                    <Skeleton w="72%" h={18} />
                    <Skeleton w="52%" h={13} />
                    <Skeleton w="82%" h={20} />
                  </div>
                ))}
              </div>
            ) : <Rows count={7} kind={kind} />}
            <Detail profile={kind === 'clients'} />
          </div>
        </>
      );
    case 'profile':
    case 'detail':
      return (
        <div className="sk-split">
          <Detail profile={kind === 'profile'} />
          <Rows count={4} />
        </div>
      );
    case 'today':
      return (
        <div className="sk-stack">
          <Skeleton w="32%" h={20} />
          <div className="sk-grid">
            {[0, 1].map(i => (
              <div key={i} className="rw sk-row">
                <Skeleton w="32%" h={48} r={12} />
                <div className="sp sk-text">
                  <Skeleton w="80%" h={15} />
                  <Skeleton w="45%" h={11} />
                </div>
              </div>
            ))}
          </div>
          <div className="sk-split">
            {[4, 3].map((n) => (
              <div key={n} className="card sk-stack sk-card">
                <Skeleton w="32%" h={20} />
                <Rows count={n} />
              </div>
            ))}
          </div>
        </div>
      );
    case 'form':
      return (
        <div className="sk-stack">
          <Skeleton w="35%" h={20} />
          <Skeleton h={126} r={16} />
          <div className="sk-grid sk-fields">
            {Array.from({ length: 8 }, (_, i) => (
              <div className="sk-text" key={i}>
                <Skeleton w="36%" h={13} />
                <Skeleton h={46} />
              </div>
            ))}
          </div>
        </div>
      );
    case 'calendar':
      return (
        <div className="sk-split">
          <div className="card sk-stack sk-card">
            <Skeleton w="36%" h={22} />
            <div className="sk-month">
              {Array.from({ length: 35 }, (_, i) => (
                <Skeleton key={i} h="clamp(32px, 5vw, 64px)" />
              ))}
            </div>
          </div>
          <Rows count={5} />
        </div>
      );
    case 'reports':
      return (
        <>
          <div className="sk-grid sk-stats">
            {[0, 1, 2, 3].map((i) => (
              <div className="card sk-stack sk-card" key={i}>
                <Skeleton w="54%" h={12} />
                <Skeleton w="72%" h={24} />
                <Skeleton w="42%" h={12} />
              </div>
            ))}
          </div>
          <div className="card sk-stack sk-card">
            <Skeleton w="30%" h={20} />
            <div className="sk-chart">
              {[35, 55, 46, 70, 61, 94, 52, 79, 55, 85, 66, 75].map((n, i) => (
                <Skeleton key={i} h={n + '%'} r={6} />
              ))}
            </div>
          </div>
        </>
      );
    case 'plans':
    case 'deals':
      return (
        <div className={kind === 'plans' ? 'sk-grid sk-plans' : 'sk-grid sk-stats'}>
          {Array.from({ length: kind === 'plans' ? 3 : 4 }, (_, i) => (
            <div className="sk-stack" key={i}>
              <Skeleton w="56%" h={20} />
              {kind === 'plans' ? (
                <Skeleton h={280} r={18} />
              ) : (
                <>
                  <Skeleton h={116} r={16} />
                  <Skeleton h={116} r={16} />
                </>
              )}
            </div>
          ))}
        </div>
      );
  }
}

// تنها یک تأخیر برای هر بار انتظار؛ دادهٔ آماده اصلاً وارد این مسیر نمی‌شود.
export function PageSkeleton({ kind }: { kind: Page }) {
  const slow = useSlow(true);
  if (!slow) return null;
  return (
    <div className={kind === 'form' ? 'main' : undefined} role="status" aria-busy="true" aria-label="در حال بارگذاری">
      <div className="hd">
        <div className="sp sk-text">
          <Skeleton w="min(60%, 180px)" h={28} />
          <Skeleton w="min(86%, 240px)" h={13} />
        </div>
        <Skeleton w="min(28%, 122px)" h={42} />
      </div>
      <div className="bd">
        <Content kind={kind} />
      </div>
    </div>
  );
}

export function SectionSkeleton({ kind }: { kind: 'results' | 'field' | 'media' | 'block' }) {
  const slow = useSlow(true);
  if (!slow) return null;
  return (
    <div role="status" aria-busy="true" aria-label="در حال بارگذاری" className={'sk-' + kind}>
      {kind === 'results' ? <Rows count={3} /> : <Skeleton h={kind === 'media' ? '100%' : kind === 'field' ? 44 : 60} />}
    </div>
  );
}
