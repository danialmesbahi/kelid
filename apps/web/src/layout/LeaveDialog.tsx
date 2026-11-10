import { ConfirmDialog } from './ConfirmDialog';

/**
 * پرسش «بیرون رفتن بدون ذخیره؟» وسط صفحه، مثل یک هشدار؛ نه نوار گوشهٔ فرم که روی گوشی جا نمی‌شد.
 * Esc و کلیک بیرون = ماندن، تا کار کسی با یک اشتباه پاک نشود.
 */
export function LeaveDialog({ onStay, onLeave }: { onStay: () => void; onLeave: () => void }) {
  return (
    <ConfirmDialog
      title="تغییرات ذخیره نشده‌اند"
      text="اگر بدون ذخیره بیرون بروید، چیزهایی که نوشته‌اید پاک می‌شود."
      yes="بیرون رفتن بدون ذخیره"
      no="ادامه ویرایش"
      onNo={onStay}
      onYes={onLeave}
    />
  );
}
