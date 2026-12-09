import { useCallback, useEffect, useState } from 'react';
import { useAuth } from './AuthContext';
import { errorText } from './api';

/** خواندن یک چیز از سرور با توکن؛ reload بعد از هر تغییر. */
export function useRemote<T>(fn: (token: string) => Promise<T>) {
  const { withToken } = useAuth();
  const [data, setData] = useState<T>();
  const [error, setError] = useState<string>();
  const reload = useCallback(
    () =>
      withToken(fn).then(
        (d) => (setData(d), setError(undefined)),
        (e: unknown) => setError(errorText(e)),
      ),
    [withToken, fn],
  );
  useEffect(() => {
    void reload();
  }, [reload]);
  return { data, error, reload };
}
