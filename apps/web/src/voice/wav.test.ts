import { describe, expect, it, vi } from 'vitest';
import { encodeWav, toWav16k } from './wav';

describe('encodeWav', () => {
  it('caps a delayed background recording at 55 seconds before upload', async () => {
    vi.stubGlobal('AudioContext', class {
      decodeAudioData = async () => ({ duration: 75 });
      close = async () => {};
    });
    vi.stubGlobal('OfflineAudioContext', class {
      constructor(_channels: number, private length: number) {}
      createBufferSource = () => ({ connect() {}, start() {} });
      startRendering = async () => ({ getChannelData: () => new Float32Array(this.length) });
    });
    try {
      const wav = await toWav16k(new Blob());
      expect(wav.size).toBe(44 + 55 * 16000 * 2);
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it('writes a 16 kHz mono 16-bit PCM header and clamps samples', async () => {
    const blob = encodeWav(new Float32Array([0, 1, -1, 2]));
    expect(blob.type).toBe('audio/wav');
    const v = new DataView(await blob.arrayBuffer());
    const tag = (at: number) => String.fromCharCode(...[0, 1, 2, 3].map((i) => v.getUint8(at + i)));
    expect([tag(0), tag(8), tag(12), tag(36)]).toEqual(['RIFF', 'WAVE', 'fmt ', 'data']);
    expect(v.getUint16(22, true)).toBe(1);
    expect(v.getUint32(24, true)).toBe(16_000);
    expect(v.getUint16(34, true)).toBe(16);
    expect(v.getUint32(40, true)).toBe(8);
    expect([0, 1, 2, 3].map((i) => v.getInt16(44 + i * 2, true))).toEqual([0, 32767, -32768, 32767]);
  });
});
