import { useNavigate } from 'react-router';
import { Icon } from '@kelid/ui';

/**
 * «+» کنار تعداد همکاران اشتراک: یک‌راست به بخش همکاران در تنظیمات، با فرم دعوت باز
 * (اگر همهٔ جاها پر باشد، همان‌جا راه ارتقا گفته می‌شود).
 */
export function SeatAdd() {
  const navigate = useNavigate();
  return (
    <button
      type="button"
      className="seat-add"
      aria-label="دعوت همکار تازه"
      title="دعوت همکار"
      onClick={() => void navigate('/settings#invite', { viewTransition: true })}
    >
      <Icon name="plus" size="s" thick />
    </button>
  );
}
