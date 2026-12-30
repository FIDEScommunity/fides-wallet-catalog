/**
 * The ways an OCSP request can be sent. Every transport sends the same DER request and returns raw bytes; none of
 * them decides anything about the answer. Verification happens in eudiSignerTrust.ts for all of them.
 *
 * curl     Tells DNS, connection, TLS, timeout and HTTP problems apart and returns Retry-After.
 * openssl  OpenSSL's own HTTP client (HTTP/1.0, minimal headers). The transport of the runs before #72.
 * fetch    Node.js fetch. Kept for diagnosis only.
 */
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

export type OcspFailureKind = 'dns' | 'connect' | 'tls' | 'timeout' | 'http' | 'invalid-response' | 'network';

export class OcspTransportError extends Error {
  constructor(readonly kind: OcspFailureKind, detail: string) {
    super(detail);
    this.name = 'OcspTransportError';
  }
}

export interface OcspHttpResponse {
  status: number;
  retryAfter?: string;
  body: Buffer;
  /** For diagnostics. Not every transport can tell. */
  httpVersion?: string;
  remoteIp?: string;
}

export type OcspTransport = (url: string, request: Buffer, timeoutMs: number) => Promise<OcspHttpResponse>;

export interface NamedOcspTransport {
  name: string;
  send: OcspTransport;
}

export const MAX_RESPONSE_BYTES = 1024 * 1024;

interface Exit {
  code: number | string;
  killed: boolean;
  stdout: string;
  stderr: string;
}

/** Arguments are passed as a list; nothing goes through a shell. */
const exec = (file: string, args: string[], timeoutMs: number): Promise<Exit> =>
  new Promise((resolve) => {
    execFile(file, args, { timeout: timeoutMs, killSignal: 'SIGKILL', maxBuffer: 1024 * 1024 }, (error, stdout, stderr) => {
      resolve({ code: error ? (error.code ?? 1) : 0, killed: Boolean(error?.killed), stdout, stderr });
    });
  });

async function inTempDir<T>(work: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'eudi-ocsp-io-'));
  try {
    return await work(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function assertHttpUrl(url: string): void {
  if (!/^https?:\/\//i.test(url)) throw new OcspTransportError('network', 'unsupported OCSP address');
}

export function opensslFailure(stderr: string, killed: boolean): OcspTransportError {
  if (killed) return new OcspTransportError('timeout', 'no answer in time');
  const status = /(?:got http code |code=)(\d{3})/i.exec(stderr)?.[1];
  if (status) return new OcspTransportError('http', `HTTP ${status}`);
  if (/redirection/i.test(stderr)) return new OcspTransportError('http', 'redirect, not followed');
  if (/content type|parse error|asn1|unexpected|max resp len/i.test(stderr)) {
    return new OcspTransportError('invalid-response', 'the answer is not an OCSP response');
  }
  if (/ssl routines|tls|certificate verify/i.test(stderr)) return new OcspTransportError('tls', 'TLS failed');
  // OpenSSL reports a failed name lookup and a refused connection the same way.
  if (/connect|BIO_lookup|getaddrinfo/i.test(stderr)) return new OcspTransportError('connect', 'no connection (OpenSSL cannot tell DNS apart)');
  if (/timeout/i.test(stderr)) return new OcspTransportError('timeout', 'no answer in time');
  return new OcspTransportError('network', 'request failed');
}

export function opensslTransport(openssl = process.env.OPENSSL_BIN ?? 'openssl'): NamedOcspTransport {
  return {
    name: 'openssl',
    send: (url, request, timeoutMs) =>
      inTempDir(async (dir) => {
        assertHttpUrl(url);
        const input = path.join(dir, 'request.der');
        const output = path.join(dir, 'response.der');
        await writeFile(input, request);
        // -noverify: these bytes are not trusted here. The caller verifies them like any other response.
        const run = await exec(
          openssl,
          ['ocsp', '-reqin', input, '-url', url, '-respout', output, '-noverify', '-timeout', String(Math.max(1, Math.ceil(timeoutMs / 1000)))],
          timeoutMs + 1000
        );
        const body = await readFile(output).catch(() => undefined);
        if (!body?.length) throw opensslFailure(run.stderr, run.killed);
        if (body.length > MAX_RESPONSE_BYTES) throw new OcspTransportError('invalid-response', 'response too large');
        return { status: 200, body };
      }),
  };
}

const CURL_KINDS: Record<number, [OcspFailureKind, string]> = {
  5: ['dns', 'proxy name not found'],
  6: ['dns', 'name not found'],
  7: ['connect', 'connection refused or unreachable'],
  28: ['timeout', 'no answer in time'],
  35: ['tls', 'TLS handshake failed'],
  51: ['tls', 'TLS certificate refused'],
  52: ['network', 'empty reply'],
  56: ['network', 'connection lost'],
  60: ['tls', 'TLS certificate refused'],
  63: ['invalid-response', 'response too large'],
};

/**
 * HTTP/1.1 by default: a responder can offer HTTP/2 over TLS and still not serve OCSP on it. qca-g1.digitalsign.pt,
 * which every list depends on, answered 404 over HTTP/2 and correctly over HTTP/1.1 (measured 2026-12-29).
 */
export function curlTransport(options: { curl?: string; httpVersion?: '--http1.1' | '--http2'; extraArgs?: string[]; name?: string } = {}): NamedOcspTransport {
  const curl = options.curl ?? process.env.CURL_BIN ?? 'curl';
  return {
    name: options.name ?? 'curl',
    send: (url, request, timeoutMs) =>
      inTempDir(async (dir) => {
        assertHttpUrl(url);
        const input = path.join(dir, 'request.der');
        const output = path.join(dir, 'response.der');
        const headers = path.join(dir, 'headers.txt');
        await writeFile(input, request);
        const seconds = (ms: number) => (Math.max(100, ms) / 1000).toFixed(2);
        // -q first: ignore any curlrc. No -L: redirects are not followed.
        const run = await exec(
          curl,
          [
            '-q', '--silent', '--show-error', '--proto', '=http,https', options.httpVersion ?? '--http1.1',
            '--connect-timeout', seconds(Math.min(timeoutMs, 5000)), '--max-time', seconds(timeoutMs),
            '--max-filesize', String(MAX_RESPONSE_BYTES),
            '--header', 'Content-Type: application/ocsp-request', '--header', 'Accept: application/ocsp-response',
            '--data-binary', `@${input}`, '--output', output, '--dump-header', headers,
            '--write-out', '%{http_code} %{http_version} %{remote_ip}',
            ...(options.extraArgs ?? []),
            url,
          ],
          timeoutMs + 2000
        );
        if (run.code !== 0) {
          const [kind, detail] = run.killed
            ? (['timeout', 'no answer in time'] as const)
            : (CURL_KINDS[Number(run.code)] ?? (['network', `curl exit ${run.code}`] as const));
          throw new OcspTransportError(kind, detail);
        }
        const [status, httpVersion, remoteIp] = run.stdout.trim().split(' ');
        const head = await readFile(headers, 'utf-8').catch(() => '');
        const body = await readFile(output).catch(() => Buffer.alloc(0));
        if (body.length > MAX_RESPONSE_BYTES) throw new OcspTransportError('invalid-response', 'response too large');
        return { status: Number(status), retryAfter: /^retry-after:\s*(.+?)\s*$/im.exec(head)?.[1], body, httpVersion, remoteIp };
      }),
  };
}

const NODE_KINDS: Record<string, OcspFailureKind> = {
  ENOTFOUND: 'dns',
  EAI_AGAIN: 'dns',
  ECONNREFUSED: 'connect',
  ENETUNREACH: 'connect',
  EHOSTUNREACH: 'connect',
  ECONNRESET: 'network',
  UND_ERR_CONNECT_TIMEOUT: 'connect',
};

export function fetchTransport(): NamedOcspTransport {
  return {
    name: 'fetch',
    send: async (url, request, timeoutMs) => {
      try {
        const response = await fetch(url, {
          method: 'POST',
          headers: { 'content-type': 'application/ocsp-request', accept: 'application/ocsp-response' },
          body: new Uint8Array(request),
          redirect: 'manual',
          signal: AbortSignal.timeout(timeoutMs),
        });
        const body = Buffer.from(await response.arrayBuffer());
        if (body.length > MAX_RESPONSE_BYTES) throw new OcspTransportError('invalid-response', 'response too large');
        return { status: response.status, retryAfter: response.headers.get('retry-after') ?? undefined, body, httpVersion: '1.1' };
      } catch (error) {
        if (error instanceof OcspTransportError) throw error;
        const { name, cause } = error as Error & { cause?: { code?: string } };
        if (name === 'TimeoutError' || name === 'AbortError') throw new OcspTransportError('timeout', 'no answer in time');
        const code = cause?.code ?? '';
        const kind = NODE_KINDS[code] ?? (/CERT|TLS|SSL/.test(code) ? 'tls' : 'network');
        throw new OcspTransportError(kind, code || 'request failed');
      }
    },
  };
}

/**
 * Order used by the crawler. The session rotates over both, so https and http each get a different client in the
 * same attempt: curl for a usable cause and Retry-After, OpenSSL because it is known to have worked on a GitHub
 * runner. FIDES_OCSP_TRANSPORTS (for example "openssl,curl") changes the order without a code change.
 */
export function defaultOcspTransports(order = process.env.FIDES_OCSP_TRANSPORTS): NamedOcspTransport[] {
  const all: Record<string, () => NamedOcspTransport> = { openssl: () => opensslTransport(), curl: () => curlTransport(), fetch: fetchTransport };
  const chosen = (order ?? '').split(',').map((name) => name.trim()).filter((name) => name in all);
  return (chosen.length ? chosen : ['curl', 'openssl']).map((name) => all[name]!());
}
