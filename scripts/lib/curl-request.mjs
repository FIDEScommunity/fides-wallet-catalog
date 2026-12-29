/**
 * HTTP through curl, the client the earlier workflow steps used for the cache invalidation.
 *
 * Arguments are passed as a list (no shell). Secret headers go to curl on stdin, so they are not in the process
 * list. Redirects are never followed, so a secret is never sent to another address.
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const USER_AGENT = 'FIDES-Catalog-Automation/1.0';

const KINDS = { 5: 'dns', 6: 'dns', 7: 'connect', 28: 'timeout', 35: 'tls', 47: 'redirect', 51: 'tls', 52: 'empty reply', 56: 'connection lost', 60: 'tls', 63: 'response too large' };

/** Plain HTTP only for a receiver on this machine (tests). */
function protocols(url) {
  const { protocol, hostname } = new URL(url);
  if (protocol === 'https:') return '=https';
  if (protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(hostname)) return '=http';
  throw new Error('only https addresses are allowed');
}

/** A value inside a quoted curl config string. */
function quoted(value) {
  if (/[\r\n\0]/.test(value)) throw new Error('a header value may not contain line breaks');
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

function responseHeaders(text) {
  const block = text.split(/\r?\n\r?\n/).filter((part) => part.startsWith('HTTP/')).at(-1) ?? '';
  const headers = {};
  for (const line of block.split(/\r?\n/).slice(1)) {
    const at = line.indexOf(':');
    if (at > 0) headers[line.slice(0, at).trim().toLowerCase()] = line.slice(at + 1).trim();
  }
  return headers;
}

/**
 * @returns a response ({status, httpVersion, contentType, bytes, connectMs, totalMs, headers, body}) or
 *          {error: cause, exitCode, totalMs} when no response arrived.
 */
export async function curlRequest({ url, headers = {}, secretHeaders = {}, form, maxTimeSeconds = 90, connectTimeoutSeconds = 15, extraArgs = [], curl = process.env.CURL_BIN || 'curl' }) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'fides-http-'));
  const bodyFile = path.join(dir, 'body');
  const headerFile = path.join(dir, 'headers');
  try {
    const args = [
      '-q', // first: ignore any curlrc on the machine
      '--silent', '--show-error', '--proto', protocols(url), '--max-redirs', '0',
      '--connect-timeout', String(connectTimeoutSeconds), '--max-time', String(maxTimeSeconds),
      '--max-filesize', String(20 * 1024 * 1024),
      '--header', `User-Agent: ${USER_AGENT}`,
      ...Object.entries(headers).flatMap(([name, value]) => ['--header', `${name}: ${quoted(value)}`]),
      // Sent as application/x-www-form-urlencoded, as by the earlier `curl --data-urlencode` step.
      ...Object.entries(form ?? {}).flatMap(([name, value]) => ['--data-urlencode', `${name}=${value}`]),
      '--output', bodyFile, '--dump-header', headerFile,
      '--write-out', '%{http_code}\n%{http_version}\n%{content_type}\n%{time_connect}\n%{time_total}',
      ...extraArgs,
      '--config', '-',
      '--url', url,
    ];
    const config = Object.entries(secretHeaders).map(([name, value]) => `header = "${name}: ${quoted(value)}"\n`).join('');
    const started = Date.now();
    const { code, stdout } = await new Promise((resolve) => {
      const child = spawn(curl, args, { stdio: ['pipe', 'pipe', 'ignore'], timeout: (maxTimeSeconds + 10) * 1000 });
      let out = '';
      child.stdout.on('data', (chunk) => (out += chunk));
      child.on('error', () => resolve({ code: 127, stdout: '' }));
      child.on('close', (exit) => resolve({ code: exit ?? 28, stdout: out }));
      child.stdin.on('error', () => {});
      child.stdin.end(config);
    });
    if (code !== 0) return { error: KINDS[code] ?? `curl exit ${code}`, exitCode: code, totalMs: Date.now() - started };
    const [status, httpVersion, contentType, connect, total] = stdout.split('\n');
    const read = (file) => {
      try {
        return readFileSync(file, 'utf8');
      } catch {
        return '';
      }
    };
    const body = read(bodyFile);
    return {
      status: Number(status),
      httpVersion,
      contentType,
      bytes: Buffer.byteLength(body),
      connectMs: Math.round(Number(connect) * 1000),
      totalMs: Math.round(Number(total) * 1000),
      headers: responseHeaders(read(headerFile)),
      body,
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Response headers that identify a request or a layer and carry nothing sensitive. */
const SAFE_HEADERS = ['server', 'x-request-id', 'x-proxy-cache', 'x-proxy-cache-info', 'x-httpd', 'cf-ray', 'retry-after', 'sg-captcha', 'x-sg-id'];

export function parseJson(text) {
  try {
    const value = JSON.parse(text);
    return value && typeof value === 'object' ? value : undefined;
  } catch {
    return undefined;
  }
}

/** What an answer looked like, without its content, cookies or anything that was sent. */
export function diagnose(response) {
  if (response.error) return `no response (${response.error}, curl exit ${response.exitCode}) after ${response.totalMs} ms`;
  const parts = [
    `HTTP ${response.status}`,
    `HTTP/${response.httpVersion}`,
    `content-type ${response.contentType || 'none'}`,
    `${response.bytes} bytes`,
    `connect ${response.connectMs} ms`,
    `total ${response.totalMs} ms`,
  ];
  for (const name of SAFE_HEADERS) {
    if (response.headers[name]) parts.push(`${name}: ${response.headers[name].slice(0, 80)}`);
  }
  if (response.headers.location) {
    try {
      const to = new URL(response.headers.location, 'http://relative.invalid');
      parts.push(`redirect to ${to.hostname === 'relative.invalid' ? '' : to.origin}${to.pathname}`);
    } catch {
      parts.push('redirect to an unreadable address');
    }
  }
  const json = parseJson(response.body);
  if (json) {
    parts.push('valid JSON');
    if (typeof json.code === 'string' && /^[a-z0-9_]{1,60}$/.test(json.code)) parts.push(`WordPress code ${json.code}`);
  } else if (!response.body.length) {
    parts.push('empty body');
  } else {
    parts.push(isChallenge(response) ? 'HTML bot challenge page (SiteGround sgcaptcha)' : /<html[\s>]/i.test(response.body) ? 'HTML page instead of JSON' : 'body is not JSON');
  }
  return parts.join(', ');
}

export function isChallenge(response) {
  return Boolean(response.headers?.['sg-captcha']) || /\/\.well-known\/(sgcaptcha|captcha)\//.test(response.body ?? '');
}
