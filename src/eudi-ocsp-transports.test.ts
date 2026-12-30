/** The OCSP transports against servers on localhost: same bytes out, causes told apart, one covering for the other. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { createTestPki } from '../tests/helpers/eudiTestPki.js';
import { createOcspSession } from './crawler/eudiOcsp.js';
import {
  curlTransport,
  defaultOcspTransports,
  fetchTransport,
  opensslTransport,
  OcspTransportError,
  type NamedOcspTransport,
} from './crawler/eudiOcspTransports.js';
import { checkSignerTrust } from './crawler/eudiSignerTrust.js';

let pki: Awaited<ReturnType<typeof createTestPki>>;
let server: Server;
let base = '';
const received: { line: string; headers: IncomingHttpHeaders; body: string }[] = [];
/** A real DER request; OpenSSL refuses to send anything else. */
let request: Buffer;
const all = (): NamedOcspTransport[] => [curlTransport(), opensslTransport(), fetchTransport()];

before(async () => {
  pki = await createTestPki();
  const file = pki.path('transport-request.der');
  execFileSync(pki.openssl, ['ocsp', '-issuer', pki.path('root.pem'), '-cert', pki.path('leaf.pem'), '-reqout', file]);
  request = readFileSync(file);
  server = createServer((incoming, response) => {
    const chunks: Buffer[] = [];
    incoming.on('data', (chunk: Buffer) => chunks.push(chunk));
    incoming.on('end', () => {
      received.push({ line: `${incoming.method} ${incoming.url} ${incoming.httpVersion}`, headers: incoming.headers, body: Buffer.concat(chunks).toString('hex') });
      if (incoming.url === '/hang') return;
      if (incoming.url === '/redirect') return void response.writeHead(302, { location: '/ok' }).end();
      if (incoming.url === '/limited') return void response.writeHead(429, { 'retry-after': '30' }).end();
      response.writeHead(200, { 'content-type': 'application/ocsp-response' }).end(Buffer.from([0x30, 0x03, 0x0a, 0x01, 0x03]));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => {
  pki.close();
  server.closeAllConnections();
  server.close();
});

const failureKind = async (transport: NamedOcspTransport, url: string, timeoutMs = 5000): Promise<string> => {
  try {
    const response = await transport.send(url, request, timeoutMs);
    return `http status ${response.status}`;
  } catch (error) {
    assert.ok(error instanceof OcspTransportError, String(error));
    return error.kind;
  }
};

describe('OCSP transports', () => {
  it('send the same bytes and content type', async () => {
    received.length = 0;
    for (const transport of all()) await transport.send(`${base}/ok`, request, 5000);
    assert.equal(received.length, 3);
    for (const entry of received) {
      assert.equal(entry.body, request.toString('hex'));
      assert.equal(entry.headers['content-type'], 'application/ocsp-request');
      assert.equal(entry.headers.cookie, undefined);
    }
  });

  it('curl asks for HTTP/1.1, because a responder may answer 404 over HTTP/2', async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'fake-curl-'));
    const fake = path.join(dir, 'curl');
    writeFileSync(fake, `#!/bin/sh\nprintf '%s\\n' "$@" > '${dir}/args'\nexit 7\n`);
    chmodSync(fake, 0o755);
    assert.equal(await failureKind(curlTransport({ curl: fake }), `${base}/ok`), 'connect');
    const args = readFileSync(path.join(dir, 'args'), 'utf-8').split('\n');
    assert.equal(args[0], '-q');
    assert.ok(args.includes('--http1.1'));
    assert.ok(!args.includes('--location') && !args.includes('-L') && !args.includes('--insecure') && !args.includes('-k'));
    rmSync(dir, { recursive: true, force: true });
  });

  it('name the cause of a failure', async () => {
    assert.equal(await failureKind(curlTransport(), 'http://does-not-exist.invalid/'), 'dns');
    assert.equal(await failureKind(fetchTransport(), 'http://does-not-exist.invalid/'), 'dns');
    const closed = createServer();
    await new Promise<void>((resolve) => closed.listen(0, '127.0.0.1', resolve));
    const free = `http://127.0.0.1:${(closed.address() as AddressInfo).port}/`;
    await new Promise<void>((resolve) => closed.close(() => resolve()));
    for (const transport of all()) assert.equal(await failureKind(transport, free), 'connect', transport.name);
    for (const transport of all()) assert.equal(await failureKind(transport, `${base}/hang`, 1000), 'timeout', transport.name);
    assert.equal(await failureKind(curlTransport(), `${base.replace('http:', 'https:')}/ok`), 'tls');
  });

  it('do not follow a redirect', async () => {
    received.length = 0;
    assert.equal(await failureKind(curlTransport(), `${base}/redirect`), 'http status 302');
    assert.equal(await failureKind(opensslTransport(), `${base}/redirect`), 'http');
    assert.deepEqual(received.map((r) => r.line.split(' ')[1]), ['/redirect', '/redirect']);
  });

  it('return Retry-After where the client can see it', async () => {
    const response = await curlTransport().send(`${base}/limited`, request, 5000);
    assert.deepEqual([response.status, response.retryAfter], [429, '30']);
  });

  it('refuse an address that is not HTTP', async () => {
    for (const transport of [curlTransport(), opensslTransport()]) {
      assert.equal(await failureKind(transport, 'file:///etc/hosts'), 'network');
    }
  });

  it('use curl and then OpenSSL unless configured otherwise', () => {
    const names = (order?: string) => defaultOcspTransports(order).map((t) => t.name);
    assert.deepEqual(names(undefined), ['curl', 'openssl']);
    assert.deepEqual(names('openssl,curl'), ['openssl', 'curl']);
    assert.deepEqual(names('nonsense'), ['curl', 'openssl']);
  });
});

describe('one transport covering for the other', () => {
  const failing = (name: string, kind: 'timeout' | 'connect' = 'timeout'): NamedOcspTransport => ({
    name,
    send: async () => {
      throw new OcspTransportError(kind, 'no answer in time');
    },
  });
  const run = async (transports: NamedOcspTransport[]) => {
    pki.setMode('normal');
    pki.index('root', [{ name: 'leaf', status: 'V' }]);
    const waits: number[] = [];
    const session = createOcspSession({ transports, sleep: async (ms) => void waits.push(ms), random: () => 0 });
    const result = await checkSignerTrust(pki.cert('leaf'), { trustStore: pki.store(), openssl: pki.openssl, ocsp: session });
    return { result, waits, record: session.checks()[0]! };
  };

  it('succeeds on a real answer from the second when the first only times out', async () => {
    const { result, waits, record } = await run([failing('curl'), opensslTransport(pki.openssl)]);
    assert.equal(result.revocation, 'good');
    assert.deepEqual(waits, [5000], 'one URL: the second transport gets the next attempt');
    assert.match(record.failures[0]!, /attempt 1 curl http: OCSP request timed out/);
  });

  it('stays unavailable, with each cause recorded, when both fail', async () => {
    const { result, record } = await run([failing('curl'), failing('openssl', 'connect')]);
    assert.equal(result.revocation, 'unavailable');
    assert.equal(record.outcome, 'unreachable');
    assert.match(record.failures.join('\n'), /curl http: OCSP request timed out[\s\S]*openssl http: OCSP responder connection failed/);
  });

  it('verifies what the second transport returns as strictly as the first', async () => {
    const forged: NamedOcspTransport = { name: 'openssl', send: async () => ({ status: 200, body: Buffer.from('not an OCSP response') }) };
    const { result, record } = await run([failing('curl'), forged]);
    assert.equal(result.revocation, 'unavailable');
    assert.equal(record.outcome, 'rejected');
  });
});
