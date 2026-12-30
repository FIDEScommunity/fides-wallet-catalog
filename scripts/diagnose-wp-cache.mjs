/**
 * Does a POST from this machine reach WordPress? Changes nothing: it never uses the real secret, so WordPress
 * refuses every request before doing anything. A JSON refusal (401) means the request arrived; a 202 or an HTML page
 * means the hosting layer in front of WordPress answered.
 *
 *   WP_INVALIDATE_URL=... node scripts/diagnose-wp-cache.mjs
 */
import { appendFileSync } from 'node:fs';
import { curlRequest, diagnose, parseJson, USER_AGENT } from './lib/curl-request.mjs';

const url = process.env.WP_INVALIDATE_URL;
if (!url) {
  console.log('::error::WP_INVALIDATE_URL is not set.');
  process.exit(1);
}
const NOT_A_SECRET = 'diagnostic-request-without-secret';
const form = { type: 'wallet' };

const viaCurl = (extraArgs) => async () => {
  const response = await curlRequest({ url, secretHeaders: { 'X-FIDES-Catalog-Secret': NOT_A_SECRET }, form, maxTimeSeconds: 30, extraArgs });
  return { reached: response.status === 401 && parseJson(response.body)?.code === 'fides_catalog_secret_invalid', text: diagnose(response) };
};

const viaFetch = async () => {
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'User-Agent': USER_AGENT, 'X-FIDES-Catalog-Secret': NOT_A_SECRET },
      body: new URLSearchParams(form),
      redirect: 'manual',
      signal: AbortSignal.timeout(30_000),
    });
    const body = await response.text();
    const reached = response.status === 401 && parseJson(body)?.code === 'fides_catalog_secret_invalid';
    return { reached, text: `HTTP ${response.status}, content-type ${response.headers.get('content-type')}, ${body.length} characters${response.headers.get('sg-captcha') ? ', sg-captcha challenge' : ''}` };
  } catch (error) {
    return { reached: false, text: `no response (${error.cause?.code ?? error.name})` };
  }
};

const variants = [
  ['curl (workflow transport)', viaCurl([])],
  ['curl --http1.1', viaCurl(['--http1.1'])],
  ['node fetch (previous transport)', viaFetch],
];
const lines = ['## Cache endpoint reachability (no changes, no secret)', ''];
let reached = 0;
for (let round = 1; round <= 3; round++) {
  for (const [name, run] of variants) {
    const result = await run();
    reached += result.reached && name.startsWith('curl (') ? 1 : 0;
    lines.push(`- round ${round}, ${name}: ${result.reached ? 'reached WordPress' : 'NOT confirmed as WordPress'} — ${result.text}`);
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
}
const text = `${lines.join('\n')}\n`;
console.log(text);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, text);
if (reached < 3) {
  console.log('::error::Not every request with the workflow transport reached WordPress.');
  process.exitCode = 1;
}
