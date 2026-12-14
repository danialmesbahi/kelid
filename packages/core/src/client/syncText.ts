import { toFaDigits } from '../persian';
import type { SyncStatus } from './syncEngine';

/** وضعیت همگام‌سازی به زبان کاربر. */
export function syncText(s: SyncStatus): { label: string; tone: 'ok' | 'busy' | 'warn' | 'bad' } {
  const queued = s.pending ? ` · ${toFaDigits(s.pending)} تغییر در صف` : '';
  switch (s.phase) {
    case 'syncing':
      return { label: 'در حال همگام‌سازی…', tone: 'busy' };
    case 'offline':
      return { label: `بدون اینترنت${queued}`, tone: 'warn' };
    case 'error':
      return { label: `همگام نشد؛ دوباره امتحان می‌شود${queued}`, tone: 'warn' };
    case 'blocked':
      return { label: 'این دستگاه مال دفتر دیگری است', tone: 'bad' };
    case 'held':
      return { label: `${toFaDigits(s.pending)} تغییر تا تمدید اشتراک همین‌جا می‌ماند`, tone: 'warn' };
    default:
      return { label: s.pending ? `${toFaDigits(s.pending)} تغییر در صف` : 'همگام با دفتر', tone: 'ok' };
  }
}
