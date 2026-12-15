import { afterEach, expect, it, vi } from 'vitest';
import { closeMessage, currentMessage, showMessage, subscribeMessages } from '../src/messages';

afterEach(async () => {
  while (currentMessage()) await closeMessage(currentMessage()!);
});

it('لمس بیرون فقط انصراف را اجرا می‌کند', async () => {
  const cancel = vi.fn();
  const remove = vi.fn();
  showMessage('حذف شود؟', undefined, [
    { text: 'ماندن', style: 'cancel', onPress: cancel },
    { text: 'حذف', style: 'destructive', onPress: remove },
  ]);
  const message = currentMessage()!;
  expect(message.tone).toBe('danger');
  await closeMessage(message);
  expect(cancel).toHaveBeenCalledOnce();
  expect(remove).not.toHaveBeenCalled();
});

it('دوبار لمس تأیید کار را تکرار نمی‌کند و پیام بعدی باقی می‌ماند', async () => {
  const changed = vi.fn();
  const unsubscribe = subscribeMessages(changed);
  const run = vi.fn();
  showMessage('اول', undefined, [{ text: 'تأیید', onPress: run }]);
  showMessage('دوم');
  const first = currentMessage()!;
  await Promise.all([closeMessage(first, first.buttons[0]), closeMessage(first, first.buttons[0])]);
  expect(run).toHaveBeenCalledOnce();
  expect(currentMessage()?.title).toBe('دوم');
  expect(currentMessage()?.buttons[0]?.text).toBe('باشه');
  expect(changed).toHaveBeenCalledTimes(3);
  unsubscribe();
});

it('شکست عملیات پیام قابل خواندن دارد', async () => {
  showMessage('ذخیره', undefined, [{ text: 'تأیید', onPress: () => Promise.reject(new Error('private')) }]);
  const message = currentMessage()!;
  await closeMessage(message, message.buttons[0]);
  expect(currentMessage()).toMatchObject({ title: 'انجام نشد', tone: 'warning' });
});
