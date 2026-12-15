import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import 'vazirmatn/Vazirmatn-Variable-font-face.css';
import '@kelid/ui/kelid.css';
import '@kelid/ui/motion.css';
import './admin.css';
import { installLatinDigits } from '@kelid/ui';
import { App } from './App';

// در برگشت سریع، روتر گاهی پیش از آماده‌شدن گذار اول، دومی را شروع می‌کند.
// روتر فقط finished را می‌خواند؛ لغو عادیِ ready را همان لحظهٔ ساخت مدیریت می‌کنیم.
if (typeof document.startViewTransition === 'function') {
  const start = document.startViewTransition;
  document.startViewTransition = (options) => {
    const transition = start.call(document, options);
    void transition.ready.catch((error: unknown) => {
      if (!(error instanceof DOMException && error.name === 'AbortError')) throw error;
    });
    return transition;
  };
  if (import.meta.hot) import.meta.hot.dispose(() => { document.startViewTransition = start; });
}

// رقم فارسی/عربی در همهٔ فیلدها همان لحظه انگلیسی می‌شود.
installLatinDigits();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
