/**
 * Compares the OCSP transports from the machine it runs on. Read only: nothing is written to the catalog.
 *
 * For every certificate the request is built once, so all transports send the same bytes with the same nonce, and
 * every answer goes through the same verification as in the crawler.
 *
 *   npm run diagnose:ocsp -- [--rounds 3] [--timeout 10000] [--json file]
 */
import { execFileSync } from 'node:child_process';
import { createHash, type X509Certificate } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { appendFileSync, writeFileSync } from 'node:fs';
import { AWL_URL, PINNED_SIGNERS, SOURCES, verifyList } from '../src/crawler/eudiRegistryEnrichment.js';
import type { OcspSession } from '../src/crawler/eudiOcsp.js';
import {
  curlTransport,
  fetchTransport,
  opensslTransport,
  OcspTransportError,
  type NamedOcspTransport,
} from '../src/crawler/eudiOcspTransports.js';
import { checkSignerTrust } from '../src/crawler/eudiSignerTrust.js';

const option = (name: string, fallback: string): string => {
  const at = process.argv.indexOf(`--${name}`);
  return at > 0 ? (process.argv[at + 1] ?? fallback) : fallback;
};
const rounds = Number(option('rounds', '3'));
const timeoutMs = Number(option('timeout', '10000'));
const openssl = process.env.OPENSSL_BIN ?? 'openssl';

const VARIANTS: NamedOcspTransport[] = [
  curlTransport(),
  curlTransport({ name: 'curl --http2', httpVersion: '--http2' }),
  curlTransport({ name: 'curl -4', extraArgs: ['-4'] }),
  curlTransport({ name: 'curl -6', extraArgs: ['-6'] }),
  opensslTransport(openssl),
  fetchTransport(),
];

interface Attempt {
  certificate: string;
  requestSha256: string;
  variant: string;
  url: string;
  round: number;
  result: string;
  detail: string;
  ms: number;
  http: string;
  ip: string;
}

const attempts: Attempt[] = [];

const comparison: OcspSession = {
  async check(input) {
    const request = await input.request();
    const requestSha256 = createHash('sha256').update(request).digest('hex').slice(0, 16);
    let good = false;
    for (let round = 1; round <= rounds; round++) {
      // Another starting point every round, so no variant is always the first to connect.
      const order = [...VARIANTS.slice(round - 1), ...VARIANTS.slice(0, round - 1)];
      for (const url of input.urls) {
        for (const variant of order) {
          const started = Date.now();
          const row = { certificate: input.certificate, requestSha256, variant: variant.name, url, round, detail: '', http: '', ip: '' };
          try {
            const response = await variant.send(url, request, timeoutMs);
            let result = `http ${response.status}`;
            let detail = '';
            if (response.status === 200) {
              const verdict = await input.interpret(response.body);
              result = verdict.kind === 'status' ? `verified ${verdict.status}` : 'refused';
              detail = verdict.kind === 'status' ? '' : verdict.detail;
              good ||= verdict.kind === 'status' && verdict.status === 'good';
            }
            attempts.push({ ...row, result, detail, ms: Date.now() - started, http: response.httpVersion ?? '', ip: response.remoteIp ?? '' });
          } catch (error) {
            const kind = error instanceof OcspTransportError ? error.kind : 'network';
            attempts.push({ ...row, result: kind, detail: (error as Error).message, ms: Date.now() - started });
          }
        }
      }
    }
    return { outcome: good ? 'good' : 'unreachable' };
  },
  checks: () => [],
};

const version = (command: string, args: string[]): string => {
  try {
    return execFileSync(command, args, { encoding: 'utf8' }).split('\n')[0]!;
  } catch {
    return 'not available';
  }
};

async function signers(): Promise<X509Certificate[]> {
  const found = new Map<string, X509Certificate>();
  for (const [name, url] of [['awl', AWL_URL], ...Object.entries(SOURCES).map(([key, source]) => [key, source.url])] as [string, string][]) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(20_000), redirect: 'error' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const { certificate } = verifyList(await response.text(), PINNED_SIGNERS, new Date());
      found.set(certificate.fingerprint256, certificate);
    } catch (error) {
      console.log(`${name}: list not usable (${(error as Error).message})`);
    }
  }
  return [...found.values()];
}

const lines: string[] = ['## OCSP transport comparison', ''];
lines.push(`- node ${process.version}`, `- ${version(openssl, ['version'])}`, `- ${version('curl', ['--version'])}`);
const proxies = ['http_proxy', 'https_proxy', 'HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY'].filter((name) => process.env[name]);
lines.push(`- proxy variables: ${proxies.join(', ') || 'none'}`);

const certificates = await signers();
lines.push(`- signer certificates to check: ${certificates.length}`);
for (const certificate of certificates) await checkSignerTrust(certificate, { openssl, ocsp: comparison });

for (const host of new Set(attempts.map((a) => new URL(a.url).hostname))) {
  const addresses = await lookup(host, { all: true }).then((all) => all.map((a) => a.address).join(', '), (error: Error) => error.message);
  lines.push(`- DNS ${host}: ${addresses}`);
}

lines.push('', '| transport | address | verified good | other results | median ms | HTTP |', '|---|---|---|---|---|---|');
const groups = Map.groupBy(attempts, (a) => `${a.variant}|${new URL(a.url).protocol}//${new URL(a.url).host}`);
for (const [key, rows] of groups) {
  const [variant, url] = key.split('|');
  const good = rows.filter((r) => r.result === 'verified good').length;
  const other = [...new Set(rows.filter((r) => r.result !== 'verified good').map((r) => `${r.result}${r.detail ? `: ${r.detail}` : ''}`))];
  const times = rows.map((r) => r.ms).sort((a, b) => a - b);
  lines.push(`| ${variant} | ${url} | ${good}/${rows.length} | ${other.join('; ').replaceAll('|', '/') || '-'} | ${times[Math.floor(times.length / 2)]} | ${[...new Set(rows.map((r) => r.http).filter(Boolean))].join(', ') || '-'} |`);
}

const text = `${lines.join('\n')}\n`;
console.log(text);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, text);
const json = option('json', '');
if (json) writeFileSync(json, `${JSON.stringify(attempts, null, 2)}\n`);
if (!attempts.some((a) => a.result === 'verified good')) {
  console.log('::error::No transport produced a verified OCSP answer.');
  process.exitCode = 1;
}
