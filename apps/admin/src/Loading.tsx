import type { ReactNode } from 'react';
import { Icon, Skeleton } from '@kelid/ui';
import { ApiError } from './api';
import { NotFound } from './NotFound';
import { errorText } from './ui';

type Load = { slow: boolean; error?: unknown; reload: () => void };
type Section = 'offices' | 'payments' | 'tickets' | 'feedback' | 'errors' | 'plans' | 'office' | 'ticket' | 'choices';

function Table({ payments }: { payments: boolean }) {
  const row = payments ? 'vendor-row vendor-prow' : 'vendor-row vendor-orow';
  return (
    <div className="card vendor-table">
      <div className={row + ' vendor-head'}>
        {Array.from({ length: payments ? 5 : 6 }, (_, i) => (
          <Skeleton key={i} w="52%" h={13} />
        ))}
      </div>
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className={row + ' vendor-placeholder'}>
          <span className="col vendor-cell-main">
            <Skeleton w={i % 2 ? '64%' : '48%'} />
            {!payments && <Skeleton w="78%" h={12} />}
          </span>
          {payments ? (
            <>
              <Skeleton w="76%" />
              <Skeleton w="78%" />
              <Skeleton w={68} h={26} r={99} />
              <span className="col">
                <Skeleton w="72%" />
                <Skeleton w="84%" h={12} />
              </span>
            </>
          ) : (
            <>
              <Skeleton w={64} h={26} r={99} />
              <span className="col">
                <Skeleton w="65%" />
                <Skeleton w="50%" h={12} />
              </span>
              <span className="col">
                <Skeleton w="75%" />
                <Skeleton w="68%" h={12} />
              </span>
              <Skeleton w="66%" />
              <Skeleton w="75%" />
            </>
          )}
        </div>
      ))}
    </div>
  );
}

function Content({ kind }: { kind: Section }) {
  switch (kind) {
    case 'offices':
    case 'payments':
      return <Table payments={kind === 'payments'} />;
    case 'office':
      return (
        <>
          <div className="facts vendor-facts">
            {[0, 1, 2, 3].map((i) => (
              <div key={i}>
                <Skeleton w="42%" h={12} />
                <Skeleton w="62%" h={18} />
                <Skeleton w="50%" h={12} />
              </div>
            ))}
          </div>
          <div className="vendor-split">
            <div className="card vendor-card">
              <Skeleton w="40%" h={20} />
              <Skeleton h={76} />
              <Skeleton w={124} h={44} style={{ alignSelf: 'flex-end' }} />
              <Skeleton w="75%" />
            </div>
            <div className="card vendor-card">
              <Skeleton w="36%" h={20} />
              {[0, 1, 2].map((i) => (
                <div key={i} className="rw vendor-meta">
                  <Skeleton w={36} h={36} r={18} />
                  <Skeleton w="46%" />
                </div>
              ))}
            </div>
          </div>
        </>
      );
    case 'ticket':
      return (
        <>
          <div className="vendor-thread">
            <div className="vendor-msg">
              <Skeleton w={82} h={12} />
              <Skeleton w="min(260px, 62vw)" />
              <Skeleton w="68%" />
            </div>
            <div className="vendor-msg us">
              <Skeleton w="min(210px, 52vw)" />
              <Skeleton w="62%" h={12} />
            </div>
          </div>
          <div className="card vendor-reply">
            <Skeleton h={138} />
            <Skeleton w="45%" />
            <Skeleton w={146} h={44} style={{ alignSelf: 'flex-end' }} />
          </div>
        </>
      );
    case 'choices':
      return (
        <div className="vendor-plans">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} h={70} />
          ))}
        </div>
      );
    case 'plans':
      return (
        <div className="col vendor-sk-plans">
          <Skeleton w={86} h={24} />
          <div className="vendor-pcs">
            {[0, 1, 2].map((i) => (
              <div key={i} className="card vendor-pc">
                <Skeleton w="46%" h={24} />
                <div className="vendor-pc-blurb">
                  <Skeleton w="86%" />
                </div>
                <Skeleton w="68%" h={34} />
                <Skeleton w="44%" />
                <div className="vendor-pc-feats">
                  <Skeleton w="82%" />
                  <Skeleton w="66%" />
                  <Skeleton w="74%" />
                </div>
                <Skeleton w="50%" h={14} />
                <Skeleton w={105} h={44} style={{ alignSelf: 'flex-end' }} />
              </div>
            ))}
          </div>
          <Skeleton w={122} h={24} />
          <Skeleton h={68} />
        </div>
      );
    default:
      return (
        <div className="card">
          {[0, 1, 2].map((i) => (
            <div key={i} className={kind === 'tickets' ? 'vendor-fb vendor-tk-row' : 'vendor-fb'}>
              <div className="vendor-meta">
                <Skeleton w={70} h={28} r={99} />
                <Skeleton w="28%" />
              </div>
              <Skeleton w={i % 2 ? '54%' : '72%'} h={20} />
              {kind === 'tickets' ? (
                <span className="vendor-tk-last">
                  <Skeleton w="50%" />
                </span>
              ) : (
                <Skeleton w={120} h={44} style={{ alignSelf: 'flex-end' }} />
              )}
            </div>
          ))}
        </div>
      );
  }
}

export function LoadState({ load, kind }: { load: Load; kind: Section }) {
  if (load.error) {
    return (
      <div className="card vendor-empty" role="alert">
        <Icon name="warn" size="l" />
        <span>{errorText(load.error)}</span>
        <button type="button" className="btn btn-s" onClick={load.reload}>
          دوباره امتحان کنید
        </button>
      </div>
    );
  }
  if (!load.slow) return null;
  return (
    <div role="status" aria-busy="true" aria-label="در حال بارگذاری" className="col vendor-placeholder">
      <Content kind={kind} />
    </div>
  );
}

export function DetailLoading({ load, kind, back }: { load: Load; kind: 'office' | 'ticket'; back: ReactNode }) {
  if (load.error instanceof ApiError && load.error.code === 'not_found') return <NotFound kind={kind} retry={load.reload} />;
  return (
    <>
      <header className="hd vendor-ohd">
        <div className="col sp vendor-hd-main vendor-sk-title">
          {back}
          {load.slow && (
            <>
              <Skeleton w="min(62%, 240px)" h={34} />
              <Skeleton w="min(88%, 380px)" h={18} />
            </>
          )}
        </div>
        {load.slow && (
          <div className={kind === 'office' ? 'vendor-acts vendor-sk-actions' : 'rw vendor-acts'}>
            {kind === 'office' ? (
              <>
                <Skeleton h={44} />
                <Skeleton h={44} />
                <Skeleton h={44} />
              </>
            ) : (
              <Skeleton w={130} h={44} />
            )}
          </div>
        )}
      </header>
      <div className="bd" style={kind === 'ticket' ? { maxWidth: 860 } : undefined}>
        <LoadState load={load} kind={kind} />
      </div>
    </>
  );
}
