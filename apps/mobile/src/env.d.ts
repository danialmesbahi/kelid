// دارایی‌هایی که Metro به شناسهٔ عددی تبدیل می‌کند.
declare module '*.ttf' {
  const id: number;
  export default id;
}
declare module '*.webp' {
  const id: number;
  export default id;
}
declare module '*.png' {
  const id: number;
  export default id;
}

// Expo متغیرهای EXPO_PUBLIC_* را هنگام ساخت جایگزین می‌کند.
declare const process: { env: { EXPO_PUBLIC_KELID_API_URL?: string; EXPO_PUBLIC_KELID_OFFLINE_PREVIEW?: string; EXPO_PUBLIC_KELID_MAC_VOICE_PORT?: string } };
