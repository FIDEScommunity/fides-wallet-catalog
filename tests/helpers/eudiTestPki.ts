/**
 * Throwaway PKI with a real OCSP responder on localhost, for the signer trust and publication tests.
 * Needs OpenSSL 3 or newer on PATH or in OPENSSL_BIN.
 */
import { execFileSync } from 'node:child_process';
import { createPrivateKey, X509Certificate, type KeyObject } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { TrustStore } from '../../src/crawler/eudiSignerTrust.js';

export type Mode = 'normal' | 'garbage' | 'http-error' | 'no-next-update' | 'unauthorised-responder' | 'foreign-responder' | 'bad-signature' | 'hang';
/** One temporary problem, used up by the next request. */
export type Glitch = 'drop' | 'http-500' | 'http-503' | 'try-later';

export async function createTestPki() {
  const OPENSSL = process.env.OPENSSL_BIN ?? 'openssl';
  const dir = mkdtempSync(path.join(tmpdir(), 'eudi-pki-test-'));
  const at = (name: string) => path.join(dir, name);
  const openssl = (...args: string[]) => execFileSync(OPENSSL, args, { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'] });
  const cert = (name: string) => new X509Certificate(readFileSync(at(`${name}.pem`)));

  let mode: Mode = 'normal';
  let server: Server;
  let glitches: { kind: Glitch; retryAfter?: string }[] = [];
  const requests: string[] = [];
  let base = '';

  function newKey(name: string, subject: string): void {
    openssl('req', '-newkey', 'rsa:2048', '-nodes', '-subj', subject, '-keyout', `${name}.key`, '-out', `${name}.csr`);
  }

  function issue(name: string, subject: string, issuer: string | null, extensions: string[]): void {
    newKey(name, subject);
    writeFileSync(at(`${name}.ext`), `${extensions.join('\n')}\n`);
    const signing = issuer ? ['-CA', `${issuer}.pem`, '-CAkey', `${issuer}.key`, '-CAcreateserial'] : ['-signkey', `${name}.key`];
    openssl('x509', '-req', '-in', `${name}.csr`, '-days', '5', '-extfile', `${name}.ext`, '-out', `${name}.pem`, ...signing);
  }

  const CA = ['basicConstraints=critical,CA:TRUE', 'keyUsage=critical,keyCertSign,cRLSign', 'subjectKeyIdentifier=hash', 'authorityKeyIdentifier=keyid'];
  const endEntity = (ocsp: string) => [
    'basicConstraints=CA:FALSE', 'keyUsage=critical,digitalSignature,nonRepudiation', 'authorityKeyIdentifier=keyid',
    `authorityInfoAccess=OCSP;URI:${base}/${ocsp}`,
  ];
  const responder = ['basicConstraints=CA:FALSE', 'keyUsage=critical,digitalSignature', 'extendedKeyUsage=OCSPSigning', 'noCheck=ignored', 'authorityKeyIdentifier=keyid'];

  /** openssl ca index line: status, expiry, revocation time, serial, file, subject. */
  function index(issuer: string, entries: { name: string; status: 'V' | 'R' }[]): void {
    const lines = entries.map(({ name, status }) => {
      const serial = cert(name).serialNumber;
      return [status, '301231235959Z', status === 'R' ? '260101000000Z' : '', serial, 'unknown', `/CN=${name}`].join('\t');
    });
    writeFileSync(at(`${issuer}.index`), lines.length ? `${lines.join('\n')}\n` : '');
  }

  server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => {
      requests.push(request.url!.slice(1));
      const glitch = glitches.shift();
      if (glitch?.kind === 'drop') return void request.socket.destroy();
      if (glitch?.kind === 'try-later') return void response.writeHead(200).end(Buffer.from([0x30, 0x03, 0x0a, 0x01, 0x03]));
      if (glitch) return void response.writeHead(glitch.kind === 'http-503' ? 503 : 500, glitch.retryAfter ? { 'retry-after': glitch.retryAfter } : {}).end();
      if (mode === 'hang') return;
      if (mode === 'http-error') return void response.writeHead(500).end();
      if (mode === 'garbage') return void response.writeHead(200, { 'content-type': 'application/ocsp-response' }).end('not an OCSP response');
      const issuer = request.url!.slice(1);
      const signer = mode === 'unauthorised-responder' ? 'plain' : mode === 'foreign-responder' ? 'foreign-ocsp' : `${issuer}-ocsp`;
      writeFileSync(at('request.der'), Buffer.concat(chunks));
      openssl('ocsp', '-index', `${issuer}.index`, '-CA', `${issuer}.pem`, '-rsigner', `${signer}.pem`, '-rkey', `${signer}.key`,
        '-reqin', 'request.der', '-respout', 'response.der', ...(mode === 'no-next-update' ? [] : ['-nmin', '30']));
      const body = readFileSync(at('response.der'));
      // Damage one byte of the signature, which sits just before the embedded responder certificate.
      if (mode === 'bad-signature') {
        const certificate = new X509Certificate(readFileSync(at(`${signer}.pem`))).raw;
        const offset = body.indexOf(certificate) - 40;
        body[offset] = body[offset]! ^ 0xff;
      }
      response.writeHead(200, { 'content-type': 'application/ocsp-response' }).end(body);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  issue('root', '/CN=root', null, CA);
  issue('inter', '/CN=inter', 'root', [...CA, `authorityInfoAccess=OCSP;URI:${base}/root`]);
  issue('other-root', '/CN=other-root', null, CA);
  issue('root-ocsp', '/CN=root-ocsp', 'root', responder);
  issue('inter-ocsp', '/CN=inter-ocsp', 'inter', responder);
  issue('foreign-ocsp', '/CN=foreign-ocsp', 'other-root', responder);
  issue('leaf', '/CN=leaf', 'root', endEntity('root'));
  issue('deep', '/CN=deep', 'inter', endEntity('inter'));
  issue('stranger', '/CN=stranger', 'other-root', endEntity('root'));
  issue('plain', '/CN=plain', 'root', ['basicConstraints=CA:FALSE', 'authorityKeyIdentifier=keyid']);

  return {
    openssl: OPENSSL,
    path: at,
    cert,
    key: (name: string): KeyObject => createPrivateKey(readFileSync(at(`${name}.key`))),
    index,
    setMode: (next: Mode) => {
      mode = next;
      glitches = [];
      requests.length = 0;
    },
    glitch: (...next: (Glitch | { kind: Glitch; retryAfter: string })[]) => {
      glitches.push(...next.map((item) => (typeof item === 'string' ? { kind: item } : item)));
    },
    /** The issuer each request was about, in order. */
    requests,
    store: (): TrustStore => ({ anchors: [cert('root')], intermediates: [cert('inter')] }),
    close: () => {
      server.closeAllConnections();
      server.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}
