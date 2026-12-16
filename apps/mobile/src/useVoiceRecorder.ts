import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { IOSOutputFormat, RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder } from 'expo-audio';
import { File } from 'expo-file-system';
import { VOICE_MAX_SECONDS } from '@kelid/core/voice';

// ضبط مستقیم WAV روی آیفون، بدون تبدیل صدا یا نگهداری آن در گالری.
const options = {
  ...RecordingPresets.HIGH_QUALITY,
  extension: '.wav',
  sampleRate: 16_000,
  numberOfChannels: 1,
  bitRate: 256_000,
  ios: { ...RecordingPresets.HIGH_QUALITY.ios, outputFormat: IOSOutputFormat.LINEARPCM },
};

type Session = {
  uri?: string;
  finishing?: boolean;
  discarded?: boolean;
  leaving?: boolean;
  timer?: ReturnType<typeof setInterval>;
  receive: (audio: string) => void;
  fail: (message: string, denied?: boolean) => void;
};

const failed = 'صدا ضبط نشد. میکروفون دستگاه را بررسی کنید و دوباره ضبط کنید.';
const resetAudio = () => setAudioModeAsync({ allowsRecording: false, playsInSilentMode: false }).catch(() => {});

export function useVoiceRecorder() {
  const active = useRef<Session | null>(null);
  const [seconds, setSeconds] = useState<number | null>(null);
  const [preparing, setPreparing] = useState(false);
  const recorder = useAudioRecorder(options, (event) => {
    const session = active.current;
    if (!session?.uri || (event.url && session.uri !== event.url)) return;
    if (event.hasError || event.mediaServicesDidReset) void finish('error');
    else if (event.isFinished) void finish('send');
  });

  const finish = useCallback(
    async (action: 'send' | 'discard' | 'error', leaving = false) => {
      const session = active.current;
      if (!session) return;
      if (action === 'discard') session.discarded = true;
      if (leaving) session.leaving = true;
      // پایان خودکار و لمس دکمه ممکن است هم‌زمان باشند.
      if (session.finishing) return;
      session.finishing = true;
      clearInterval(session.timer);
      let audio = '';
      try {
        if (session.uri) {
          await recorder.stop();
          if (action === 'send' && !session.discarded) {
            const file = new File(session.uri);
            if (file.size >= 1000 && file.size <= 4 * 1024 * 1024) audio = await file.base64();
          }
        }
      } catch {
        audio = '';
      } finally {
        if (session.uri) {
          try {
            const file = new File(session.uri);
            if (file.exists) file.delete();
          } catch {
            // فایل ممکن است قبلاً از حافظهٔ موقت پاک شده باشد.
          }
        }
        await resetAudio();
        active.current = null;
        if (!session.leaving) {
          setPreparing(false);
          setSeconds(null);
        }
      }
      if (session.discarded || AppState.currentState !== 'active') return;
      if (audio) session.receive(audio);
      else session.fail(failed);
    },
    [recorder],
  );

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active' && active.current?.uri) void finish('discard');
    });
    return () => {
      sub.remove();
      void finish('discard', true);
    };
  }, [finish]);

  const start = async (receive: Session['receive'], fail: Session['fail']) => {
    if (active.current) return;
    const session: Session = { receive, fail };
    active.current = session;
    setPreparing(true);
    try {
      const permission = await requestRecordingPermissionsAsync();
      if (active.current !== session || session.discarded) return;
      if (!permission.granted) {
        await finish('discard');
        if (!session.leaving) fail('برای ضبط مستقیم صدا، دسترسی میکروفون را در تنظیمات آیفون فعال کنید.', true);
        return;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      if (active.current !== session || session.discarded) return void resetAudio();
      await recorder.prepareToRecordAsync();
      if (active.current !== session || session.discarded) return;
      session.uri = recorder.uri ?? undefined;
      if (!session.uri) throw new Error('missing recording');
      if (AppState.currentState === 'background') return void finish('discard');
      recorder.record({ forDuration: VOICE_MAX_SECONDS });
      const started = Date.now();
      setSeconds(0);
      setPreparing(false);
      session.timer = setInterval(() => {
        const elapsed = Math.floor((Date.now() - started) / 1000);
        if (elapsed > 0 && elapsed < VOICE_MAX_SECONDS && recorder.isRecording === false) {
          void finish('error');
          return;
        }
        if (elapsed >= VOICE_MAX_SECONDS) void finish('send');
        else setSeconds(elapsed);
      }, 250);
    } catch {
      if (active.current === session) void finish('error');
    }
  };

  return { start, finish, seconds, preparing };
}
