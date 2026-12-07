import { useState } from 'react';
import { useNavigate } from 'react-router';
import { Icon } from '@kelid/ui';
import { toFaDigits } from '@kelid/core';
import { NewTicketDialog } from '../support/NewTicketDialog';

/**
 * «+» کنار تعداد همکاران اشتراک: جای بیشتر برای همکار تازه.
 * دورهٔ آزمایشی: صفحهٔ خرید که تعداد نفرات همان‌جا بالا می‌رود.
 * اشتراک خریده‌شده: تغییر پلن در برنامه نیست، پس پیام آماده به پشتیبانی.
 */
export function SeatAdd({ trial, planName, seats }: { trial: boolean; planName: string; seats: number }) {
  const navigate = useNavigate();
  const [ask, setAsk] = useState(false);
  return (
    <>
      <button
        type="button"
        className="seat-add"
        aria-label="افزودن همکار بیشتر به اشتراک"
        title="همکار بیشتر"
        onClick={() => (trial ? void navigate('/plans', { viewTransition: true }) : setAsk(true))}
      >
        <Icon name="plus" size="s" thick />
      </button>
      {ask && (
        <NewTicketDialog
          topic="billing"
          subject="افزایش تعداد همکاران"
          text={`می‌خواهم تعداد همکاران اشتراک دفترم (پلن ${planName}، الان ${toFaDigits(seats)} نفر) را بیشتر کنم. تعداد تازه: `}
          onClose={() => setAsk(false)}
        />
      )}
    </>
  );
}
