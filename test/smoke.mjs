// Smoke test: generates real tokens, runs the built CLI, asserts on JSON output.
// Run: npm test  (requires `npm run build` first)
import { SignJWT } from 'jose';
import { execFileSync } from 'child_process';
import assert from 'assert';

const secret = new TextEncoder().encode('test-secret');
const nowSec = Math.floor(Date.now() / 1000);

const makeToken = (iat, exp, claims = {}) =>
  new SignJWT({ sub: 'user-1', scope: 'read write', ...claims })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt(iat)
    .setExpirationTime(exp)
    .sign(secret);

const run = (...args) =>
  JSON.parse(execFileSync('node', ['dist/cli.js', ...args, '--json'], { encoding: 'utf8' }));

// Valid token, correct secret
const valid = await makeToken(nowSec - 600, nowSec + 3600);
let [r] = run(valid, '--secret', 'test-secret');
assert.strictEqual(r.valid, true, 'token should be valid');
assert.strictEqual(r.signatureValid, true, 'signature should verify');
assert.strictEqual(r.signatureAlg, 'HS256');
assert.strictEqual(r.payload.sub, 'user-1', 'payload claims should be included');

// Wrong secret
[r] = run(valid, '--secret', 'wrong-secret');
assert.strictEqual(r.signatureValid, false, 'wrong secret should fail verification');

// Expired token — expired but signature still valid
const expired = await makeToken(nowSec - 7200, nowSec - 3600);
[r] = run(expired, '--secret', 'test-secret');
assert.strictEqual(r.valid, false, 'expired token should be invalid');
assert.strictEqual(r.signatureValid, true, 'expired token signature should still verify');

// Bearer prefix stripping
[r] = run(`Bearer ${valid}`);
assert.strictEqual(r.valid, true, 'Bearer prefix should be stripped');

// Garbage input → error entry + exit code 1
try {
  execFileSync('node', ['dist/cli.js', 'not-a-jwt', '--json'], { encoding: 'utf8' });
  assert.fail('garbage token should exit non-zero');
} catch (e) {
  assert.strictEqual(e.status, 1, 'exit code should be 1');
  const [bad] = JSON.parse(e.stdout);
  assert.strictEqual(bad.error, 'not a valid JWT');
}

console.log('✓ all smoke tests passed');
