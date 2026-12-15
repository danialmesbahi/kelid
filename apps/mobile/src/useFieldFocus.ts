import { useCallback, useEffect, useRef } from 'react';
import { Keyboard, type ScrollViewInstance, type TextInputInstance } from 'react-native';
import { useReducedMotion } from './motion';

/** پس از نمایش پیام زیر فیلد، خود ورودی در وسط بخش قابل مشاهده قرار می‌گیرد. */
export function useFieldFocus<K extends string>() {
  const scrollRef = useRef<ScrollViewInstance>(null);
  const inputs = useRef<Partial<Record<K, TextInputInstance>>>({});
  const target = useRef<TextInputInstance | null>(null);
  const reduced = useReducedMotion();

  const center = useCallback(() => {
    const scroll = scrollRef.current;
    const content = scroll?.getInnerViewRef();
    const input = target.current;
    if (!scroll || !content || !input?.isFocused()) return;
    input.measureLayout(content, (_x, y, _w, height) => {
      scroll.measureInWindow((_left, top, _width, viewport) => {
        if (!input.isFocused() || target.current !== input) return;
        const keyboard = Keyboard.metrics();
        const visible = keyboard ? Math.min(viewport, keyboard.screenY - top) : viewport;
        scroll.scrollTo({ y: Math.max(0, y - (visible - height) / 2), animated: !reduced });
      });
    });
  }, [reduced]);

  useEffect(() => {
    // فرم هنگام نمایش صفحه‌کلید کوتاه‌تر می‌شود.
    const sub = Keyboard.addListener('keyboardDidShow', () => requestAnimationFrame(center));
    return () => sub.remove();
  }, [center]);

  const field = (key: K) => (node: TextInputInstance | null) => {
    if (node) inputs.current[key] = node;
    else delete inputs.current[key];
  };
  const focus = (key: K) => {
    requestAnimationFrame(() => {
      const input = inputs.current[key];
      if (!input) return;
      target.current = input;
      input.focus();
      requestAnimationFrame(center);
    });
  };
  return { scrollRef, field, focus };
}
