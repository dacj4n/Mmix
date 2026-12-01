import { Mp3Encoder } from '@breezystack/lamejs';

const SAMPLE_RATE = 44100;
const SECONDS = 10;
const FREQUENCY = 440;
const BLOCK_SIZE = 1152;

export function createTestToneMp3(): Buffer {
  const encoder = new Mp3Encoder(1, SAMPLE_RATE, 128);
  const sampleCount = SAMPLE_RATE * SECONDS;
  const chunks: Buffer[] = [];

  for (let offset = 0; offset < sampleCount; offset += BLOCK_SIZE) {
    const length = Math.min(BLOCK_SIZE, sampleCount - offset);
    const samples = new Int16Array(length);

    for (let index = 0; index < length; index += 1) {
      const position = offset + index;
      const fade = Math.min(
        1,
        position / (SAMPLE_RATE * 0.05),
        (sampleCount - position) / (SAMPLE_RATE * 0.15),
      );
      const value =
        Math.sin((2 * Math.PI * FREQUENCY * position) / SAMPLE_RATE) * fade * 0.22 * 32767;
      samples[index] = Math.max(-32768, Math.min(32767, Math.round(value)));
    }

    const encoded = encoder.encodeBuffer(samples);
    if (encoded.length > 0) {
      chunks.push(Buffer.from(encoded));
    }
  }

  const flushed = encoder.flush();
  if (flushed.length > 0) {
    chunks.push(Buffer.from(flushed));
  }

  return Buffer.concat(chunks);
}
