// نشانی بی # را پیش از ساخته شدن روتر به ریشه برمی‌گرداند
import './cleanPath';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// فونت متغیر: یک فایل برای همهٔ وزن‌ها به جای پنج فایل جدا
import 'vazirmatn/Vazirmatn-Variable-font-face.css';
import '@kelid/ui/kelid.css';
import '@kelid/ui/motion.css';
import './app.css';
import { installLatinDigits } from '@kelid/ui';
import { App } from './App';
import { registerPwa } from './pwa';
import { openStore } from './data';
import { installErrorCapture } from './beta/beta';

// مسیریابی با # است؛ آدرسی مثل ‎/menu‎ (بدون #) به ‎/#/menu‎ برمی‌گردد تا نوار آدرس روی دامنهٔ اصلی بماند (خواستهٔ مهدی).
// فقط وب: در دسکتاپ صفحه از file:// باز می‌شود و مسیرش واقعی است.
const { protocol, pathname, search, hash } = window.location;
if (protocol.startsWith('http') && pathname !== '/' && pathname !== '/index.html') {
  const route = hash.length > 2 ? hash : `#${pathname}`;
  window.history.replaceState(window.history.state, '', `/${search}${route}`);
}

// خطاهای پیش‌بینی‌نشده از همین لحظه در صف گزارش می‌روند (ابزار بتا).
installErrorCapture();

// رقم فارسی/عربی در همهٔ فیلدها همان لحظه انگلیسی می‌شود.
installLatinDigits();

// نصب روی گوشی و کار بدون اینترنت فقط در وب
registerPwa();

// باز کردن دیتابیس هم‌زمان با اولین رندر شروع می‌شود، نه بعد از آن
void openStore();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
