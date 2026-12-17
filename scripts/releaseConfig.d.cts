export function client(target: 'web' | 'site' | 'admin' | 'mobile', env: Record<string, string | undefined>, mode?: string): string;
export function desktopDownloads(mode: string, reports: unknown): { windows: string; mac: string };
