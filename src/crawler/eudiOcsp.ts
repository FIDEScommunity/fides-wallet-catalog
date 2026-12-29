/**
 * OCSP over HTTP with bounded retries. OpenSSL builds the request and verifies the answer; the transport is done here
 * so that timeouts, unreachable responders, HTTP status codes and Retry-After can be told apart.
 *
 * Only transport problems are retried. A response that arrived and was refused (signature, responder, expiry, status)
 * or that says "revoked" is final. A session shares one check per certificate and issuer within a crawl.
 */

export interface OcspRetryPolicy {
  maxAttempts: number;
  /** Wait before attempt 2, 3, ... The last value repeats. */
  delaysMs: number[];
  /** Random extra wait, as a fraction of the delay. */
  jitter: number;
  requestTimeoutMs: number;
  /** Longest time one certificate check may take, waits included. */
  checkBudgetMs: number;
  /** Longest time all checks of one synchronisation may take, counted from the first check. */
  totalBudgetMs: number;
}

export const DEFAULT_OCSP_POLICY: OcspRetryPolicy = {
  maxAttempts: 4,
  delaysMs: [5_000, 15_000, 45_000],
  jitter: 0.2,
  requestTimeoutMs: 10_000,
  checkBudgetMs: 150_000,
  totalBudgetMs: 240_000,
};

export interface OcspHttpResponse {
  status: number;
  retryAfter?: string;
  body: Buffer;
}

export type OcspTransport = (url: string, request: Buffer, timeoutMs: number) => Promise<OcspHttpResponse>;

/** What one received response means. `retry` is only for a responder that asks to come back later. */
export type OcspVerdict =
  | { kind: 'status'; status: 'good' | 'revoked'; nextUpdate: number }
  | { kind: 'rejected'; detail: string }
  | { kind: 'retry'; detail: string };

export type OcspOutcome = 'good' | 'revoked' | 'rejected' | 'unreachable';

export interface OcspCheck {
  certificate: string;
  outcome: OcspOutcome;
  attempts: number;
  requests: number;
  durationMs: number;
  /** How often this verified result was used again in the same crawl. */
  reused: number;
  /** One line per failed request, then the final problem. */
  failures: string[];
  detail?: string;
}

export interface OcspResult {
  outcome: OcspOutcome;
  detail?: string;
}

export interface OcspSessionOptions {
  policy?: Partial<OcspRetryPolicy>;
  transport?: OcspTransport;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
  clock?: () => number;
}

export interface OcspCheckRequest {
  /** Certificate and issuer. Checks with the same key are done once. */
  key: string;
  certificate: string;
  urls: string[];
  request: () => Promise<Buffer>;
  interpret: (body: Buffer) => Promise<OcspVerdict>;
}

export interface OcspSession {
  check(input: OcspCheckRequest): Promise<OcspResult>;
  checks(): OcspCheck[];
}

const TRANSIENT_HTTP = new Set([408, 425, 429, 500, 502, 503, 504]);
const MAX_RESPONSE_BYTES = 1024 * 1024;

export const httpOcspTransport: OcspTransport = async (url, request, timeoutMs) => {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/ocsp-request', accept: 'application/ocsp-response' },
    body: new Uint8Array(request),
    redirect: 'manual',
    signal: AbortSignal.timeout(timeoutMs),
  });
  const body = Buffer.from(await response.arrayBuffer());
  if (body.length > MAX_RESPONSE_BYTES) throw new Error('response too large');
  return { status: response.status, retryAfter: response.headers.get('retry-after') ?? undefined, body };
};

/** Seconds or an HTTP date. */
export function retryAfterMs(value: string | undefined, now: number): number {
  if (!value) return 0;
  if (/^\d+$/.test(value.trim())) return Number(value) * 1000;
  const date = Date.parse(value);
  return Number.isNaN(date) ? 0 : Math.max(0, date - now);
}

export function createOcspSession(options: OcspSessionOptions = {}): OcspSession {
  const policy: OcspRetryPolicy = { ...DEFAULT_OCSP_POLICY, ...options.policy };
  const transport = options.transport ?? httpOcspTransport;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const random = options.random ?? Math.random;
  const clock = options.clock ?? Date.now;
  const records: OcspCheck[] = [];
  const shared = new Map<string, { record: OcspCheck; result: Promise<OcspResult & { validUntil?: number }> }>();
  let totalDeadline: number | undefined;

  async function perform(input: OcspCheckRequest, record: OcspCheck): Promise<OcspResult & { validUntil?: number }> {
    const started = clock();
    totalDeadline ??= started + policy.totalBudgetMs;
    const deadline = Math.min(started + policy.checkBudgetMs, totalDeadline);
    const finish = (outcome: OcspOutcome, detail?: string, validUntil?: number) => {
      record.outcome = outcome;
      record.durationMs = clock() - started;
      if (detail) record.detail = detail;
      if (detail && record.failures[record.failures.length - 1] !== detail) record.failures.push(detail);
      return { outcome, detail, validUntil };
    };
    const request = await input.request();
    let problem = 'OCSP retry time budget was used up';

    for (let attempt = 1; attempt <= policy.maxAttempts; attempt++) {
      if (clock() >= deadline) return finish('unreachable', `OCSP retry time budget was used up after ${record.attempts} attempt(s): ${problem}`);
      record.attempts = attempt;
      let transient = false;
      let retryAfter = 0;
      for (const url of input.urls) {
        const remaining = deadline - clock();
        if (remaining <= 0) break;
        const host = new URL(url).protocol.replace(':', '');
        record.requests++;
        let response: OcspHttpResponse;
        try {
          response = await transport(url, request, Math.min(policy.requestTimeoutMs, remaining));
        } catch (error) {
          const name = (error as Error).name;
          problem = name === 'TimeoutError' || name === 'AbortError' ? 'OCSP request timed out' : 'OCSP responder unreachable (network error)';
          transient = true;
          record.failures.push(`attempt ${attempt} ${host}: ${problem}`);
          continue;
        }
        if (response.status !== 200) {
          problem = `OCSP responder answered HTTP ${response.status}`;
          if (TRANSIENT_HTTP.has(response.status)) {
            transient = true;
            retryAfter = Math.max(retryAfter, retryAfterMs(response.retryAfter, clock()));
          }
          record.failures.push(`attempt ${attempt} ${host}: ${problem}`);
          continue;
        }
        const verdict = await input.interpret(response.body);
        if (verdict.kind === 'status') return finish(verdict.status, undefined, verdict.nextUpdate);
        if (verdict.kind === 'rejected') return finish('rejected', verdict.detail);
        problem = verdict.detail;
        transient = true;
        record.failures.push(`attempt ${attempt} ${host}: ${problem}`);
      }
      if (!transient) return finish('rejected', problem);
      if (attempt === policy.maxAttempts) break;
      const base = policy.delaysMs[Math.min(attempt, policy.delaysMs.length) - 1] ?? 0;
      const wait = Math.max(Math.round(base * (1 + policy.jitter * random())), retryAfter);
      if (clock() + wait >= deadline) {
        return finish('unreachable', `OCSP retry time budget does not allow another attempt after ${attempt}: ${problem}`);
      }
      await sleep(wait);
    }
    return finish('unreachable', `OCSP unavailable after ${record.attempts} attempt(s): ${problem}`);
  }

  return {
    async check(input) {
      const existing = shared.get(input.key);
      if (existing) {
        const result = await existing.result;
        // A verified answer is only reused while it is still current.
        if (result.validUntil === undefined || clock() <= result.validUntil) {
          existing.record.reused++;
          return result;
        }
      }
      const record: OcspCheck = { certificate: input.certificate, outcome: 'unreachable', attempts: 0, requests: 0, durationMs: 0, reused: 0, failures: [] };
      records.push(record);
      const result = perform(input, record);
      shared.set(input.key, { record, result });
      return result;
    },
    checks: () => records.map((record) => ({ ...record, failures: [...record.failures] })),
  };
}
