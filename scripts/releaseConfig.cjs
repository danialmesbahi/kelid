// تنظیمات ساخت عمومی‌اند. مقدار متغیر اشتباه هرگز در متن خطا چاپ نمی‌شود.
function origin(value, key, preview = false) {
  const valid = /^https:\/\/(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(value || '');
  if (!valid || (!preview && /(?:\/|\.)(?:example\.(?:org|com|net)|test|localhost|example|invalid|local|internal)$/.test(value))) {
    throw new Error(key + ' باید نشانی HTTPS واقعی و بدون مسیر باشد.');
  }
  return value;
}

function client(target, env, mode) {
  const preview = mode === 'preview-launch';
  if (env.NODE_ENV && env.NODE_ENV !== 'production') throw new Error('ساخت انتشار با NODE_ENV توسعه مجاز نیست.');
  if (env.VITE_E2E_OTP || env.VITE_DEMO_CATALOG_URL || env.EXPO_PUBLIC_KELID_OFFLINE_PREVIEW || env.EXPO_PUBLIC_KELID_MAC_VOICE_PORT) {
    throw new Error('تنظیمات آزمایش و پیش‌نمایش را از محیط انتشار بردارید.');
  }
  if (target === 'mobile') return origin(env.EXPO_PUBLIC_KELID_API_URL, 'EXPO_PUBLIC_KELID_API_URL');
  if (target === 'admin') return origin(env.VITE_ADMIN_API_URL, 'VITE_ADMIN_API_URL', preview);
  if (target === 'site') {
    const site = origin(env.VITE_SITE_URL, 'VITE_SITE_URL', preview);
    const domain = new URL(site).hostname;
    if (env.VITE_SITE_API_URL !== 'https://api.' + domain || env.VITE_SITE_APP_URL !== 'https://app.' + domain) {
      throw new Error('نشانی‌های برنامه و سرور باید با دامنهٔ سایت یکسان باشند.');
    }
    return site;
  }
  if (target !== 'web') throw new Error('بستر ساخت ناشناخته است.');
  const api = origin(env.VITE_KELID_API_URL, 'VITE_KELID_API_URL', preview);
  const key = env.VITE_KELID_LICENSE_KEY || '';
  const bytes = Buffer.from(key, 'base64url');
  if (bytes.length !== 32 || bytes.toString('base64url') !== key || bytes.every((b) => !b) || key === 'I_UYFLmVD4B6Keak4m76BO-F2qZ6j6DYds_BPbqhstc') {
    throw new Error('VITE_KELID_LICENSE_KEY باید کلید عمومی واقعی مجوز باشد.');
  }
  if (env.VITE_MAP_TILES && env.VITE_MAP_TILES !== api.replace('https://api.', 'https://app.') + '/maps/iran.json') {
    throw new Error('نشانی نقشهٔ داخلی با میزبان برنامه هم‌خوانی ندارد.');
  }
  return api;
}

// نشانی‌ها از گزارش بازبینی دو بسته ساخته می‌شوند و از محیط محلی نمی‌آیند.
function desktopDownloads(mode, reports) {
  if (mode !== 'web-launch' || reports === null) return { windows: '', mac: '' };
  const { windows, mac } = reports;
  if (
    windows?.verification !== 'Authenticode' ||
    mac?.verification !== 'Developer ID + notarization' ||
    typeof windows.version !== 'string' ||
    !/^\d+\.\d+\.\d+$/.test(windows.version) ||
    windows.version !== mac.version ||
    ![windows.sha256, mac.sha256].every((value) => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value)) ||
    windows.sha256 === mac.sha256
  ) {
    throw new Error('گزارش تایید فایل‌های دسکتاپ کامل نیست.');
  }
  return {
    windows: `/download/${windows.sha256}/Boomelk-Setup-${windows.version}.exe`,
    mac: `/download/${mac.sha256}/Boomelk-${mac.version}-universal.dmg`,
  };
}

module.exports = { client, desktopDownloads };
