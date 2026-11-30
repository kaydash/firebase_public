// Hybrid inference core: one call site that runs on-device (Gemini Nano in Chrome) when
// available and falls back to cloud Gemini otherwise, and reports where it actually ran.
import {
  getGenerativeModel,
  InferenceMode,
  InferenceSource,
  type GenerativeModel,
  type HybridParams,
} from 'firebase/ai';
import { ai } from '../firebase';

export type Route = 'on_device' | 'in_cloud';

export interface HybridResult {
  text: string;
  route: Route;
  latencyMs: number;
  mode: InferenceMode;
}

const CLOUD_MODEL = import.meta.env.VITE_CLOUD_MODEL || 'gemini-3.5-flash-lite';

const cache = new Map<string, GenerativeModel>();

export function hybridModel(mode: InferenceMode, systemInstruction?: string): GenerativeModel {
  const key = `${mode}|${systemInstruction ?? ''}`;
  let model = cache.get(key);
  if (!model) {
    const params: HybridParams = {
      mode,
      onDeviceParams: {
        createOptions: {
          expectedInputs: [{ type: 'text', languages: ['en'] }],
          expectedOutputs: [{ type: 'text', languages: ['en'] }],
          ...(systemInstruction
            ? { initialPrompts: [{ role: 'system', content: [{ type: 'text', value: systemInstruction }] }] }
            : {}),
        },
      },
      inCloudParams: {
        model: CLOUD_MODEL,
        ...(systemInstruction ? { systemInstruction } : {}),
      },
    };
    model = getGenerativeModel(ai, params);
    cache.set(key, model);
  }
  return model;
}

export async function runHybrid(
  prompt: string,
  opts: { mode?: InferenceMode; systemInstruction?: string } = {},
): Promise<HybridResult> {
  const mode = opts.mode ?? InferenceMode.PREFER_ON_DEVICE;
  const started = performance.now();
  const result = await hybridModel(mode, opts.systemInstruction).generateContent(prompt);
  const route: Route =
    result.response.inferenceSource === InferenceSource.ON_DEVICE ? 'on_device' : 'in_cloud';
  return {
    text: result.response.text(),
    route,
    latencyMs: Math.round(performance.now() - started),
    mode,
  };
}
