import { useState } from 'react';
import { Icon } from '@kelid/ui';
import { InviteDialog } from '../auth/TeamSection';

/** «+» کنار تعداد همکاران اشتراک: فرم دعوت همکار در پنجره، بی رفتن به صفحهٔ دیگر. */
export function SeatAdd() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="seat-add" aria-label="دعوت همکار تازه" title="دعوت همکار" onClick={() => setOpen(true)}>
        <Icon name="plus" size="s" thick />
      </button>
      {open && <InviteDialog onClose={() => setOpen(false)} />}
    </>
  );
}
