import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useVoiceRecorder } from '../src/useVoiceRecorder';

const native = vi.hoisted(() => ({
  permission: vi.fn(),
  prepare: vi.fn(),
  record: vi.fn(),
  recording: true,
  setSeconds: vi.fn(),
  stop: vi.fn(),
  read: vi.fn(),
  remove: vi.fn(),
  state: (_state: string) => {},
  cleanup: () => {},
  event: (_event: { url: string; isFinished: boolean }) => {},
}));
vi.mock('react', () => ({
  useCallback: (fn: unknown) => fn,
  useRef: (current: unknown) => ({ current }),
  useState: (v: unknown) => [v, v === null ? native.setSeconds : vi.fn()],
  useEffect: (fn: () => () => void) => {
    native.cleanup = fn();
  },
}));
vi.mock('react-native', () => ({
  AppState: {
    currentState: 'active',
    addEventListener: (_name: string, fn: typeof native.state) => {
      native.state = fn;
      return { remove: vi.fn() };
    },
  },
}));
vi.mock('expo-audio', () => ({
  IOSOutputFormat: { LINEARPCM: 'pcm' },
  RecordingPresets: { HIGH_QUALITY: { ios: {} } },
  requestRecordingPermissionsAsync: native.permission,
  setAudioModeAsync: async () => {},
  useAudioRecorder: (_opts: unknown, fn: typeof native.event) => {
    native.event = fn;
    return { isRecording: native.recording, uri: 'file:///voice.wav', prepareToRecordAsync: native.prepare, record: native.record, stop: native.stop };
  },
}));
vi.mock('expo-file-system', () => ({
  File: class {
    size = 9000;
    exists = true;
    base64 = native.read;
    delete = native.remove;
  },
}));

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetAllMocks();
  native.recording = true;
  native.permission.mockResolvedValue({ granted: true });
  native.read.mockResolvedValue('audio');
});
afterEach(() => {
  native.cleanup();
  vi.useRealTimers();
});

describe('ضبط فرم آیفون', () => {
  it('denied permission offers microphone settings and sends nothing', async () => {
    native.permission.mockResolvedValue({ granted: false });
    const fail = vi.fn(),
      send = vi.fn();
    await useVoiceRecorder().start(send, fail);
    expect(fail).toHaveBeenCalledWith(expect.stringContaining('میکروفون'), true);
    expect(native.record).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });
  it('does not show a running timer when the native microphone failed to start', async () => {
    native.recording = false;
    const fail = vi.fn();
    const send = vi.fn();
    await useVoiceRecorder().start(send, fail);
    await vi.advanceTimersByTimeAsync(1500);
    expect(fail).toHaveBeenCalledOnce();
    expect(send).not.toHaveBeenCalled();
    expect(native.remove).toHaveBeenCalledOnce();
  });
  it('sends the finished recording once and deletes the temporary file', async () => {
    const mic = useVoiceRecorder();
    const receive = vi.fn();
    await mic.start(receive, vi.fn());
    await vi.advanceTimersByTimeAsync(2100);
    await mic.finish('send');
    native.event({ url: 'file:///voice.wav', isFinished: true });
    expect(receive).toHaveBeenCalledExactlyOnceWith('audio');
    expect(native.remove).toHaveBeenCalledOnce();
    expect(native.stop).toHaveBeenCalledOnce();
  });
  it('tracks the elapsed seconds and resets the recording timer on cancellation', async () => {
    const mic = useVoiceRecorder();
    const send = vi.fn();
    await mic.start(send, vi.fn());
    expect(native.setSeconds).toHaveBeenLastCalledWith(0);
    await vi.advanceTimersByTimeAsync(27_000);
    expect(native.setSeconds).toHaveBeenLastCalledWith(27);
    await vi.advanceTimersByTimeAsync(27_000);
    expect(native.setSeconds).toHaveBeenLastCalledWith(54);
    await mic.finish('discard');
    await vi.advanceTimersByTimeAsync(2000);
    expect(native.setSeconds).toHaveBeenLastCalledWith(null);
    expect(send).not.toHaveBeenCalled();
    await mic.start(send, vi.fn());
    expect(native.setSeconds).toHaveBeenLastCalledWith(0);
    await mic.finish('discard');
  });
  it('caps both timers and sends the recording only once', async () => {
    const mic = useVoiceRecorder(),
      send = vi.fn();
    await mic.start(send, vi.fn());
    expect(native.record).toHaveBeenCalledWith({ forDuration: 55 });
    await vi.advanceTimersByTimeAsync(55000);
    native.event({ url: 'file:///voice.wav', isFinished: true });
    await mic.finish('send');
    expect(native.stop).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledExactlyOnceWith('audio');
    expect(native.remove).toHaveBeenCalledOnce();
  });
  it.each(['background', 'unmount', 'discard'])('cancels pending uploads on %s', async (action) => {
    const mic = useVoiceRecorder(),
      send = vi.fn();
    await mic.start(send, vi.fn());
    const sending = mic.finish('send');
    await Promise.resolve();
    if (action === 'unmount') native.cleanup();
    else if (action === 'background') native.state('background');
    else await mic.finish('discard');
    await sending;
    expect(send).not.toHaveBeenCalled();
    expect(native.remove).toHaveBeenCalledOnce();
  });
});
