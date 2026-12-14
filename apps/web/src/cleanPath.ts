// مسیریابی با # است (App.tsx)؛ نشانی‌ای مثل ‎/menu‎ که بی # تایپ شود به ریشهٔ دامین برمی‌گردد
// و مسیرش به بعد از # می‌رود، تا نشانی‌های عجیبی مثل ‎/menu#/‎ دیده نشوند (خواستهٔ مهدی).
// باید پیش از ساخته شدن روتر اجرا شود؛ برای همین اولین import در main.tsx است.
// Electron با file:// باز می‌شود و مسیرش فایل index.html است؛ به آن دست نمی‌زنیم.
if (/^https?:$/.test(location.protocol)) {
  const { pathname, search, hash } = location;
  if (pathname !== '/' && pathname !== '/index.html') {
    const route = hash.length > 2 ? hash : `#${pathname.replace(/\/+$/, '')}`;
    history.replaceState(history.state, '', `/${search}${route}`);
  }
}

export {};
