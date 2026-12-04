import { STT_RATE, STT_SECONDS, encodeWav } from '@shared/stt';

/** Downmix and resample the browser's recording without playing it back. */
export async function recordingToWav(blob: Blob): Promise<Uint8Array<ArrayBuffer>> {
  if (!blob.size || blob.size > 8 * 1024 * 1024) throw new Error('invalid recording');
  // The decoder resamples to this context's rate. A single-channel render
  // then performs the standard Web Audio downmix for stereo microphones.
  const decoder = new OfflineAudioContext(1, 1, STT_RATE);
  const decoded = await decoder.decodeAudioData(await blob.arrayBuffer());
  const frames = Math.min(decoded.length, STT_RATE * STT_SECONDS);
  const output = new OfflineAudioContext(1, frames, STT_RATE);
  const source = output.createBufferSource();
  source.buffer = decoded;
  source.connect(output.destination);
  source.start();
  return encodeWav((await output.startRendering()).getChannelData(0));
}
