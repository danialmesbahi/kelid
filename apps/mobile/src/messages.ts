export type MessageButton = {
  text: string;
  style?: 'cancel' | 'destructive';
  onPress?: () => void | Promise<void>;
};

export type Message = {
  title: string;
  detail?: string;
  buttons: MessageButton[];
  tone: 'info' | 'success' | 'warning' | 'danger';
};

// پیام‌های هم‌زمان، از جمله خطای عملیات بعد از تأیید، نباید روی هم باز شوند.
const queue: Message[] = [];
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((fn) => fn());
export const currentMessage = () => queue[0];
export function subscribeMessages(fn: () => void) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

export function showMessage(title: string, detail?: string, buttons: MessageButton[] = [{ text: 'باشه' }], tone: Message['tone'] = 'info') {
  queue.push({ title, detail, buttons, tone: buttons.some((b) => b.style === 'destructive') ? 'danger' : tone });
  changed();
}

export async function closeMessage(message: Message, button?: MessageButton) {
  if (currentMessage() !== message) return;
  queue.shift();
  changed();
  const selected = button ?? message.buttons.find((b) => b.style === 'cancel');
  try {
    await selected?.onPress?.();
  } catch {
    showMessage('انجام نشد', 'دوباره امتحان کنید.', undefined, 'warning');
  }
}
