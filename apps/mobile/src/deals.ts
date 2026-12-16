import { runAction } from './actions';
import { formatPlaque, type Deal, type DealStage, type Listing, type ListingStatus } from '@kelid/core';
import { useStore } from './data';
import { useToast } from './Toast';

export const STAGE_LABEL: Record<DealStage, string> = {
  talking: 'مذاکره',
  deposit: 'بیعانه',
  signed: 'امضا شد',
  done: 'تمام شد',
  lost: 'سر نگرفت',
};

/** همان قاعدهٔ وب (apps/web/src/deals/actions.ts): وضعیت فایل همراه مرحلهٔ معامله. undefined یعنی دست نخورد. */
export function listingStatusFor(stage: DealStage, cur: ListingStatus): ListingStatus | undefined {
  if (stage === 'done') return cur === 'closed' ? undefined : 'closed';
  if (stage === 'lost') return cur === 'negotiating' || cur === 'reserved' ? 'active' : undefined;
  return cur === 'active' || cur === 'closed' ? 'negotiating' : undefined;
}

/**
 * بردن معامله به مرحلهٔ دیگر، با وضعیت فایل و یک «برگرداندن» برای هر دو.
 * quiet: پروندهٔ معامله تغییر را خودش نشان می‌دهد و «برگرداندن» را کنار مرحله‌ها می‌گذارد؛ اعلانی نمی‌آید.
 */
export function useMoveDeal() {
  const store = useStore();
  const toast = useToast();
  return async (d: Deal, l: Listing | undefined, stage: DealStage, opts?: { quiet?: boolean }): Promise<(() => Promise<boolean>) | undefined> => {
    if (d.stage === stage) return undefined;
    const prevStage = d.stage;
    const prevClosedAt = d.closedAt;
    const prevStatus = l?.status;
    const status = l ? listingStatusFor(stage, l.status) : undefined;
    if (!(await runAction(() => store.updateDeal(d.id, { stage }, status), 'مرحله معامله تغییر نکرد'))) return;
    const file = l ? `فایل ${formatPlaque(l.plaque)}` : 'فایل';
    const text =
      stage === 'done'
        ? `معامله شد · ${file} «${l?.deal === 'sale' ? 'فروخته شد' : 'اجاره رفت'}» خورد`
        : stage === 'lost'
          ? `معامله سر نگرفت${status === 'active' ? ` · ${file} دوباره موجود است` : ''}`
          : `معامله به «${STAGE_LABEL[stage]}» رفت`;
    const undo = () => runAction(
      () => store.updateDeal(d.id, { stage: prevStage, closedAt: prevClosedAt }, status ? prevStatus : undefined),
      'مرحله معامله برنگشت',
    );
    if (!opts?.quiet) toast(text, { label: 'برگرداندن', run: undo });
    return undo;
  };
}
