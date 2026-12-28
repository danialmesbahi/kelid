import { lazy, Suspense, useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { Icon, Skeleton } from '@kelid/ui';
import { useAuth } from '../auth';
import { errorText, useLoad, useSlow } from '../ui';
import './mag.css';

// This route is lazy. Start loading the rich editor alongside the article request.
const editor = import('./Editor');
const Composer = lazy(() => editor);

function Field({ height = 46 }: { height?: number }) {
  return (
    <div className="lbl">
      <Skeleton w="28%" h={14} />
      <Skeleton h={height} />
    </div>
  );
}

function EditorLoading({ creating = false }: { creating?: boolean }) {
  const { search } = useLocation();
  const slow = useSlow(true);
  return (
    <>
      <header className="hd mag-hd">
        <Link to={'/mag' + search} className="btn btn-back">
          <Icon name="chr" size="s" />
          بومگ
        </Link>
        <h1 className="t1 sp">{creating ? 'مطلب جدید' : 'ویرایش مطلب'}</h1>
        {slow && <Skeleton w="min(24%, 112px)" h={44} />}
      </header>
      {slow && (
        <div className="bd ad-placeholder" role="status" aria-busy="true" aria-label="در حال آماده‌سازی ویرایشگر">
          <div className="mg-layout">
            <div className="mg-fields">
              <Field height={56} />
              <Field height={110} />
              <Skeleton w="35%" />
              <div className="card mg-options mg-fields">
                <div className="rw" style={{ gap: 8 }}>
                  {Array.from({ length: 7 }, (_, i) => (
                    <Skeleton key={i} w="9%" h={32} />
                  ))}
                </div>
                <Skeleton h={40} />
                {[92, 100, 72, 96, 86, 49].map((width, i) => (
                  <Skeleton key={width} w={width + '%'} style={i === 3 ? { marginTop: 16 } : undefined} />
                ))}
              </div>
            </div>
            <div className="card mg-options mg-fields">
              <Field />
              <Field />
              <Skeleton w="45%" />
              <Skeleton h="auto" style={{ aspectRatio: '1.9' }} />
              <Field />
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function Existing({ id }: { id: string }) {
  const { search } = useLocation();
  const [key] = useState(() => crypto.randomUUID());
  const { queries } = useAuth();
  const { data, error, reload } = useLoad('mag-' + key, (a, t) => a.magPost(t, id), 'mag');
  useEffect(
    () => () => {
      queries.delete('mag-' + key);
    },
    [key, queries],
  );
  if (data) return <Composer post={data} />;
  if (!error) return <EditorLoading />;
  return (
    <div className="hd">
      <Link className="btn btn-back" to={'/mag' + search}>
        بومگ
      </Link>
      <span role="alert">{errorText(error)}</span>
      <button className="btn btn-s" onClick={reload}>
        تلاش دوباره
      </button>
    </div>
  );
}

export function MagEditor() {
  const { id } = useParams();
  const creating = id === 'new';
  return <Suspense fallback={<EditorLoading creating={creating} />}>{creating ? <Composer /> : <Existing key={id} id={id!} />}</Suspense>;
}
