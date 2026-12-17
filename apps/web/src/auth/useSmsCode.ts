import { useCallback, useEffect, useEffectEvent, useRef } from 'react';
import { toEnDigits } from '@kelid/core';

async function readSms(signal: AbortSignal): Promise<string | undefined> {
  try {
    const result = await navigator.credentials.get({ otp: { transport: ['sms'] }, signal } as CredentialRequestOptions);
    if (result && 'code' in result && typeof result.code === 'string') return toEnDigits(result.code);
  } catch {
    // Unsupported, dismissed and cancelled prompts leave manual entry available.
  }
}

// Start before requesting the SMS. Even a fast reply must wait for the matching form.
export function useSmsCode(ready: boolean, accept: (code: string) => void) {
  const pending = useRef<{ controller: AbortController; result: Promise<string | undefined> } | null>(null);
  const receive = useEffectEvent(accept);
  const cancel = useCallback(() => {
    pending.current?.controller.abort();
    pending.current = null;
  }, []);

  const start = () => {
    cancel();
    if (!window.isSecureContext || !('OTPCredential' in window) || !navigator.credentials?.get) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 120_000);
    controller.signal.addEventListener('abort', () => clearTimeout(timer), { once: true });
    pending.current = { controller, result: readSms(controller.signal) };
  };

  useEffect(() => cancel, [cancel]);
  useEffect(() => {
    const request = pending.current;
    if (!ready || !request) return;
    let current = true;
    void request.result.then((code) => {
      if (!current || request !== pending.current || request.controller.signal.aborted) return;
      cancel();
      if (code) receive(code);
    });
    return () => { current = false; };
  }, [ready, cancel]);

  return { start, cancel };
}
