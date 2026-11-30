// "What if every check went to the cloud?" Replays this session's check moments against a
// fixed requests-per-minute limit (sliding 60 s window), the way a cloud-only checker would hit it.

export interface CheckEvent {
  at: number; // ms timestamp of the moment a check was triggered
  route: 'on_device' | 'in_cloud' | 'code';
  seeded?: boolean;
}

export interface CounterfactualResult {
  total: number;
  limitRpm: number;
  first429AtMs: number | null; // ms after the first event
  throttled: number; // requests that would have received 429 (no retry)
  backlogAtEnd: number; // requests still queued at the end if a client waited and retried
  maxPerMinute: number;
  actualCloud: number;
  actualOnDevice: number;
  actualCode: number;
  spanMs: number;
}

export function simulate(events: CheckEvent[], limitRpm = 15): CounterfactualResult {
  const ev = [...events].sort((a, b) => a.at - b.at);
  const res: CounterfactualResult = {
    total: ev.length,
    limitRpm,
    first429AtMs: null,
    throttled: 0,
    backlogAtEnd: 0,
    maxPerMinute: 0,
    actualCloud: ev.filter((e) => e.route === 'in_cloud').length,
    actualOnDevice: ev.filter((e) => e.route === 'on_device').length,
    actualCode: ev.filter((e) => e.route === 'code').length,
    spanMs: ev.length ? ev[ev.length - 1].at - ev[0].at : 0,
  };
  if (!ev.length) return res;
  const t0 = ev[0].at;

  // 1) Naive client: fire every check, count rejections.
  const accepted: number[] = [];
  for (const e of ev) {
    while (accepted.length && e.at - accepted[0] >= 60_000) accepted.shift();
    if (accepted.length >= limitRpm) {
      res.throttled++;
      if (res.first429AtMs === null) res.first429AtMs = e.at - t0;
    } else {
      accepted.push(e.at);
    }
  }

  // 2) Peak requests in any 60 s window.
  let j = 0;
  for (let i = 0; i < ev.length; i++) {
    while (ev[i].at - ev[j].at >= 60_000) j++;
    res.maxPerMinute = Math.max(res.maxPerMinute, i - j + 1);
  }

  // 3) Patient client: queue and send as soon as the window allows. Backlog = still waiting at the end.
  const sent: number[] = [];
  const end = ev[ev.length - 1].at;
  let queue = 0;
  let next = 0;
  for (let t = t0; t <= end; t += 250) {
    while (next < ev.length && ev[next].at <= t) {
      queue++;
      next++;
    }
    while (sent.length && t - sent[0] >= 60_000) sent.shift();
    while (queue > 0 && sent.length < limitRpm) {
      sent.push(t);
      queue--;
    }
  }
  res.backlogAtEnd = queue;
  return res;
}

export function fmtDuration(ms: number): string {
  const s = Math.round(ms / 1000);
  const m = Math.floor(s / 60);
  return m ? `${m} min ${String(s % 60).padStart(2, '0')} s` : `${s} s`;
}
