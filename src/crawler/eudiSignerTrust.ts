/**
 * Trust check for a register signing certificate: path to a pinned trust anchor, then OCSP for every
 * certificate below that anchor.
 *
 * Only a response that OpenSSL verifies, from the issuer or its delegated responder, that is current and
 * says "good" counts. Anything else (unreachable, unverifiable, expired, unknown) is not "good".
 * Retries for an unreachable responder are in eudiOcsp.ts.
 */
import { X509Certificate } from 'node:crypto';
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { EudiRevocation } from '../types/eudiRegistry.js';
import { createOcspSession, type OcspSession, type OcspVerdict } from './eudiOcsp.js';
import { INTERMEDIATE_PEMS, TRUST_ANCHOR_PEMS } from './eudiTrustStore.js';

export interface SignerTrust {
  chainVerified: boolean;
  revocation: EudiRevocation;
  /** Why the check did not succeed. For logs and the sync report. */
  detail?: string;
}

export interface TrustStore {
  anchors: X509Certificate[];
  intermediates: X509Certificate[];
}

export interface SignerTrustOptions {
  trustStore?: TrustStore;
  openssl?: string;
  now?: Date;
  /** Shared per crawl, so one certificate is asked about only once. */
  ocsp?: OcspSession;
}

const OCSP_SIGNING = '1.3.6.1.5.5.7.3.9';
const CLOCK_SKEW_MS = 5 * 60 * 1000;

export const defaultTrustStore = (): TrustStore => ({
  anchors: TRUST_ANCHOR_PEMS.map((pem) => new X509Certificate(pem)),
  intermediates: INTERMEDIATE_PEMS.map((pem) => new X509Certificate(pem)),
});

interface Run {
  code: number;
  stdout: string;
  stderr: string;
}

const run = (openssl: string, args: string[]): Promise<Run> =>
  new Promise((resolve) => {
    execFile(openssl, args, { encoding: 'utf8', timeout: 40_000, maxBuffer: 4 * 1024 * 1024 }, (error, stdout, stderr) => {
      const code = error ? (typeof error.code === 'number' ? error.code : 1) : 0;
      resolve({ code, stdout: String(stdout), stderr: error && !stderr ? error.message : String(stderr) });
    });
  });

const issuedBy = (subject: X509Certificate, issuer: X509Certificate): boolean => {
  try {
    return subject.checkIssued(issuer) && subject.verify(issuer.publicKey);
  } catch {
    return false;
  }
};

/** Path from the certificate up to and including a trust anchor, or undefined. */
export function buildTrustPath(certificate: X509Certificate, store: TrustStore): X509Certificate[] | undefined {
  const chain = [certificate];
  for (let depth = 0; depth < 4; depth++) {
    const current = chain[chain.length - 1]!;
    const anchor = store.anchors.find((candidate) => issuedBy(current, candidate));
    if (anchor) return [...chain, anchor];
    const next = store.intermediates.find((candidate) => !chain.includes(candidate) && issuedBy(current, candidate));
    if (!next) return undefined;
    chain.push(next);
  }
  return undefined;
}

export function ocspUrls(certificate: X509Certificate): string[] {
  const url = /OCSP - URI:(\S+)/.exec(certificate.infoAccess ?? '')?.[1];
  if (!url) return [];
  // The response is signed, so plain HTTP is a safe second route to the same responder.
  return url.startsWith('https://') ? [url, `http://${url.slice('https://'.length)}`] : [url];
}

const nonceIn = (text: string): string | undefined => /OCSP Nonce:\s*\n\s*([0-9A-Fa-f]+)/.exec(text)?.[1];

/** A responder may leave the nonce out. One that is there must be the one that was sent. */
export function nonceMatches(sent: string | undefined, responseText: string): boolean {
  const at = responseText.indexOf('OCSP Response Data:');
  const answered = at < 0 ? undefined : nonceIn(responseText.slice(at));
  return answered === undefined || answered === sent;
}

/** Read one `openssl ocsp -resp_text` run. Returns a status only for a verified and current response. */
export function parseOcspResult(result: Run, subjectFile: string, now: Date): { status?: 'good' | 'revoked'; nextUpdate?: number; detail?: string } {
  if (result.code !== 0) return { detail: `OCSP failed: ${firstProblem(result)}` };
  if (!/^\s*Response verify OK\s*$/m.test(result.stderr)) return { detail: 'OCSP response signature was not verified' };
  if (/Status times invalid|Nonce Verify error|Response Verify Failure/i.test(result.stderr)) {
    return { detail: `OCSP response rejected: ${firstProblem(result)}` };
  }
  const lines = result.stdout.split('\n');
  const at = lines.findIndex((line) => line.startsWith(`${subjectFile}: `));
  if (at < 0) return { detail: 'OCSP response has no status for this certificate' };
  const status = lines[at]!.slice(subjectFile.length + 2).trim();
  const block: string[] = [];
  for (const line of lines.slice(at + 1)) {
    if (!line.startsWith('\t')) break;
    block.push(line.trim());
  }
  const time = (label: string): number => Date.parse(block.find((line) => line.startsWith(label))?.slice(label.length) ?? '');
  const thisUpdate = time('This Update: ');
  const nextUpdate = time('Next Update: ');
  if (Number.isNaN(thisUpdate) || thisUpdate - now.getTime() > CLOCK_SKEW_MS) return { detail: 'OCSP This Update is missing or in the future' };
  if (Number.isNaN(nextUpdate) || now.getTime() - nextUpdate > CLOCK_SKEW_MS) return { detail: 'OCSP response is expired or has no Next Update' };
  if (status === 'good' || status === 'revoked') return { status, nextUpdate };
  return { detail: `OCSP status is ${status || 'empty'}` };
}

function firstProblem(result: Run): string {
  const lines = `${result.stderr}\n${result.stdout}`.split('\n').map((line) => line.trim()).filter(Boolean);
  return lines.find((line) => /error|fail|invalid|unauthorized/i.test(line)) ?? lines[0] ?? `exit ${result.code}`;
}

/** Certificates a responder put in its answer must themselves be acceptable for this issuer. */
async function checkResponderCertificates(
  openssl: string,
  text: string,
  issuer: X509Certificate,
  trustFile: string,
  dir: string
): Promise<string | undefined> {
  const pems = text.match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g) ?? [];
  for (const [index, pem] of pems.entries()) {
    const responder = new X509Certificate(pem);
    if (responder.ca) continue;
    if (!responder.keyUsage?.includes(OCSP_SIGNING)) return 'OCSP responder certificate lacks the OCSP Signing purpose';
    if (!issuedBy(responder, issuer)) return 'OCSP responder certificate was not issued by the certificate issuer';
    const file = path.join(dir, `responder-${index}.pem`);
    writeFileSync(file, `${pem}\n`);
    const verified = await run(openssl, ['verify', '-partial_chain', '-trusted', trustFile, '-purpose', 'ocsphelper', file]);
    if (verified.code !== 0) return `OCSP responder certificate chain: ${firstProblem(verified)}`;
  }
  return undefined;
}

export async function checkSignerTrust(certificate: X509Certificate, options: SignerTrustOptions = {}): Promise<SignerTrust> {
  const openssl = options.openssl ?? process.env.OPENSSL_BIN ?? 'openssl';
  const version = (await run(openssl, ['version'])).stdout.trim();
  // LibreSSL exits 0 on an unverifiable OCSP response, so it cannot be used for this check.
  if (!/^OpenSSL ([3-9]|\d{2,})\./.test(version)) {
    return { chainVerified: false, revocation: 'not-checked', detail: `OpenSSL 3 or newer is required, found "${version || 'none'}" (set OPENSSL_BIN)` };
  }
  const chain = buildTrustPath(certificate, options.trustStore ?? defaultTrustStore());
  if (!chain) return { chainVerified: false, revocation: 'not-checked', detail: 'no trusted issuer for the signing certificate' };

  const dir = mkdtempSync(path.join(os.tmpdir(), 'eudi-signer-'));
  try {
    const files = chain.map((cert, index) => {
      const file = path.join(dir, `cert-${index}.pem`);
      writeFileSync(file, cert.toString());
      return file;
    });
    const anchorFile = files[files.length - 1]!;
    const leafArgs = ['verify', '-partial_chain', '-trusted', anchorFile];
    if (chain.length > 2) {
      const untrusted = path.join(dir, 'untrusted.pem');
      writeFileSync(untrusted, chain.slice(1, -1).map((cert) => cert.toString()).join(''));
      leafArgs.push('-untrusted', untrusted);
    }
    const chainResult = await run(openssl, [...leafArgs, files[0]!]);
    if (chainResult.code !== 0) return { chainVerified: false, revocation: 'not-checked', detail: `certificate chain: ${firstProblem(chainResult)}` };

    const session = options.ocsp ?? createOcspSession();
    // Top down, so an intermediate is known to be unrevoked before its own answers are used.
    for (let i = chain.length - 2; i >= 0; i--) {
      const urls = ocspUrls(chain[i]!);
      if (!urls.length) return { chainVerified: true, revocation: 'unavailable', detail: 'certificate has no OCSP address' };
      const trustFile = path.join(dir, `trust-${i}.pem`);
      writeFileSync(trustFile, chain.slice(i + 1).map((cert) => cert.toString()).join(''));
      const requestFile = path.join(dir, `request-${i}.der`);
      const issuerArgs = ['ocsp', '-issuer', files[i + 1]!, '-cert', files[i]!];
      let answers = 0;
      let sentNonce: string | undefined;
      const result = await session.check({
        key: `${chain[i]!.fingerprint256}|${chain[i + 1]!.fingerprint256}`,
        certificate: `${/CN=(.*)/.exec(chain[i]!.subject)?.[1] ?? 'unnamed'} (${chain[i]!.fingerprint256.replace(/:/g, '').slice(0, 16).toLowerCase()})`,
        urls,
        request: async () => {
          const made = await run(openssl, [...issuerArgs, '-reqout', requestFile, '-req_text']);
          if (made.code !== 0) throw new Error(`OCSP request could not be built: ${firstProblem(made)}`);
          sentNonce = nonceIn(made.stdout);
          return readFileSync(requestFile);
        },
        interpret: async (body): Promise<OcspVerdict> => {
          const responseFile = path.join(dir, `response-${i}-${answers++}.der`);
          writeFileSync(responseFile, body);
          const verified = await run(openssl, [
            ...issuerArgs, '-no_nonce', '-respin', responseFile,
            '-CAfile', trustFile, '-no-CApath', '-no-CAstore', '-partial_chain', '-resp_text',
          ]);
          const busy = /Responder Error: (trylater|internalerror)/i.exec(`${verified.stdout}\n${verified.stderr}`);
          if (busy) return { kind: 'retry', detail: `OCSP responder asked to try later (${busy[1]!.toLowerCase()})` };
          if (!nonceMatches(sentNonce, verified.stdout)) return { kind: 'rejected', detail: 'OCSP response rejected: Nonce Verify error' };
          const parsed = parseOcspResult(verified, files[i]!, options.now ?? new Date());
          if (!parsed.status) return { kind: 'rejected', detail: parsed.detail ?? 'OCSP response rejected' };
          const responderProblem = await checkResponderCertificates(openssl, verified.stdout, chain[i + 1]!, trustFile, dir);
          if (responderProblem) return { kind: 'rejected', detail: responderProblem };
          return { kind: 'status', status: parsed.status, nextUpdate: parsed.nextUpdate! };
        },
      });
      if (result.outcome === 'revoked') return { chainVerified: true, revocation: 'revoked', detail: 'a certificate in the chain is revoked' };
      if (result.outcome !== 'good') return { chainVerified: true, revocation: 'unavailable', detail: result.detail };
    }
    return { chainVerified: true, revocation: 'good' };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
