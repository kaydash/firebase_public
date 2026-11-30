// Client-side token bucket for cloud calls and helpers for HTTP 429 handling.

export class TokenBucket {
  private tokens: number;
  private last: number;
  private rpm: number;

  constructor(rpm: number) {
    this.rpm = rpm;
    this.tokens = rpm;
    this.last = Date.now();
  }

  setRpm(rpm: number): void {
    this.refill();
    this.rpm = rpm;
    this.tokens = Math.min(this.tokens, rpm);
  }

  get capacity(): number {
    return this.rpm;
  }

  private refill(): void {
    const now = Date.now();
    this.tokens = Math.min(this.rpm, this.tokens + ((now - this.last) / 60_000) * this.rpm);
    this.last = now;
  }

  available(): number {
    this.refill();
    return Math.floor(this.tokens);
  }

  /** Milliseconds until one token is available (0 when available now). */
  waitMs(): number {
    this.refill();
    if (this.tokens >= 1) return 0;
    return Math.ceil(((1 - this.tokens) / this.rpm) * 60_000);
  }

  take(): boolean {
    this.refill();
    if (this.tokens >= 1) {
      this.tokens -= 1;
      return true;
    }
    return false;
  }
}

export function is429(e: unknown): boolean {
  const err = e as { customErrorData?: { status?: number }; message?: string; code?: string };
  if (err?.customErrorData?.status === 429) return true;
  const msg = `${err?.message ?? ''} ${err?.code ?? ''}`;
  return /\b429\b|RESOURCE_EXHAUSTED|quota/i.test(msg);
}

export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(t);
      reject(new DOMException('aborted', 'AbortError'));
    });
  });
}

/** Rejects with a TimeoutError when the promise does not settle in time. */
export function withTimeout<T>(p: Promise<T>, ms: number, onTimeout?: () => void): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => {
      onTimeout?.();
      reject(new DOMException(`timed out after ${ms} ms`, 'TimeoutError'));
    }, ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}
