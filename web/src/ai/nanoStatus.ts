// On-device model status for the UI: is Gemini Nano usable in this Chrome, and download progress.
export type NanoAvailability = 'unsupported' | 'unavailable' | 'downloadable' | 'downloading' | 'available';

interface LanguageModelStatic {
  availability(options?: unknown): Promise<string>;
  create(options?: unknown): Promise<{ destroy(): void }>;
}

function api(): LanguageModelStatic | undefined {
  return (globalThis as unknown as { LanguageModel?: LanguageModelStatic }).LanguageModel;
}

const TEXT_EN = {
  expectedInputs: [{ type: 'text', languages: ['en'] }],
  expectedOutputs: [{ type: 'text', languages: ['en'] }],
};

export async function nanoAvailability(timeoutMs = 8000): Promise<NanoAvailability> {
  const lm = api();
  if (!lm) return 'unsupported';
  const timeout = new Promise<NanoAvailability>((resolve) => setTimeout(() => resolve('unavailable'), timeoutMs));
  const check = lm.availability(TEXT_EN).then((v) => v as NanoAvailability).catch(() => 'unavailable' as const);
  return Promise.race([check, timeout]);
}

/** Starts the model download. Must be called from a user gesture (click). */
export async function downloadNano(onProgress: (fraction: number) => void): Promise<void> {
  const lm = api();
  if (!lm) throw new Error('Prompt API not available in this browser');
  const session = await lm.create({
    ...TEXT_EN,
    monitor(m: EventTarget) {
      m.addEventListener('downloadprogress', (e) => onProgress((e as unknown as { loaded: number }).loaded));
    },
  });
  session.destroy();
}
