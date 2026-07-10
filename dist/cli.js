#!/usr/bin/env node
/**
 * jwt-timeline
 * Terminal tool to visualize JWT expiration timeline with bar, skew support, JSON mode,
 * file/stdin input, signature verification (HS* secret or RS/ES via JWKS), and live watch mode.
 *
 * Usage examples:
 *   jwt-timeline eyJ...                            # single token
 *   jwt-timeline token1 token2                     # multiple tokens
 *   jwt-timeline - < token.txt                     # stdin
 *   jwt-timeline --file access.txt                 # from file
 *   jwt-timeline eyJ... --secret mysecret123       # verify HS* signature
 *   jwt-timeline eyJ... --jwks                     # verify via JWKS discovered from iss
 *   jwt-timeline eyJ... --jwks https://.../jwks.json
 *   jwt-timeline eyJ... --watch                    # live countdown
 *   jwt-timeline eyJ... --now 2025-03-04T14:00:00 --skew 60 --width 80
 */
import { Command } from 'commander';
import { decodeJwt, decodeProtectedHeader, compactVerify, jwtVerify, createRemoteJWKSet, } from 'jose';
import { format, fromUnixTime, differenceInMinutes } from 'date-fns';
import chalk, { Chalk } from 'chalk';
import { readFileSync } from 'fs';
// Single source of truth for the version — read from package.json (dist/cli.js sits one level below it)
const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
// Strip surrounding quotes and "Authorization: Bearer" prefixes people paste from logs/curl
const cleanToken = (s) => s
    .trim()
    .replace(/^["']|["']$/g, '')
    .replace(/^authorization:\s*/i, '')
    .replace(/^bearer\s+/i, '')
    .trim();
const program = new Command();
program
    .name('jwt-timeline')
    .description('Visualize JWT expiration timeline in your terminal')
    .version(version)
    .addHelpText('after', `
Examples:
  $ jwt-timeline eyJhbGciOi...              decode a token
  $ jwt-timeline token1 token2              compare multiple tokens
  $ jwt-timeline --file access.txt          read token from a file
  $ cat token.txt | jwt-timeline -          read token from stdin
  $ jwt-timeline eyJ... --secret mykey      verify HS256/384/512 signature
  $ jwt-timeline eyJ... --jwks              verify RS/ES signature (JWKS from iss claim)
  $ jwt-timeline eyJ... --watch             live countdown until expiry
  $ jwt-timeline eyJ... --json              machine-readable output`)
    .argument('[tokens...]', 'One or more JWT strings, or "-" to read from stdin (optional if using --file)')
    .option('--now <time>', 'Override current time (ISO string or timestamp for testing)')
    .option('--skew <seconds>', 'Clock skew tolerance in seconds', '30')
    .option('--width <n>', 'Bar width (characters)', '50')
    .option('--file <path...>', 'Read JWT from one or more file paths (can be repeated)')
    .option('--secret <key>', 'Verify signature using shared secret (HS* only)')
    .option('--jwks [url]', 'Verify signature via JWKS (RS/ES). URL optional — discovered from the token\'s iss claim')
    .option('--watch', 'Live-update the timeline every second (Ctrl+C to exit)')
    .option('--no-header', 'Hide header banner')
    .option('--no-color', 'Disable color output')
    .option('--json', 'Output computed details as JSON instead of a timeline')
    .action(async (tokens, options) => {
    const c = options.color === false ? new Chalk({ level: 0 }) : chalk;
    try {
        const allInputs = [];
        // Collect from positional arguments
        for (const t of tokens) {
            if (t === '-') {
                const data = await new Promise((resolve) => {
                    let buf = '';
                    process.stdin.setEncoding('utf8');
                    process.stdin.on('data', (chunk) => (buf += chunk));
                    process.stdin.on('end', () => resolve(buf.trim()));
                });
                const cleaned = cleanToken(data);
                if (!cleaned) {
                    console.error(c.red('Error: stdin was empty — pipe a token in, e.g. cat token.txt | jwt-timeline -'));
                    process.exit(1);
                }
                allInputs.push({ source: 'stdin', token: cleaned });
            }
            else if (t.trim()) {
                allInputs.push({ source: 'direct', token: cleanToken(t) });
            }
        }
        // Collect from --file (supports multiple)
        if (options.file) {
            const files = Array.isArray(options.file) ? options.file : [options.file];
            for (const filePath of files) {
                try {
                    const content = cleanToken(readFileSync(filePath, 'utf8'));
                    allInputs.push({ source: `file:${filePath}`, token: content });
                }
                catch (e) {
                    console.error(c.red(`Error reading file ${filePath}: ${e.message}`));
                    process.exit(1);
                }
            }
        }
        if (allInputs.length === 0) {
            // No token given — show full help instead of a bare error
            program.help({ error: true });
        }
        const skewSeconds = Number(options.skew) || 0;
        let barLength = Number(options.width) || 50;
        const startNow = options.now ? new Date(options.now) : new Date();
        if (isNaN(startNow.getTime())) {
            console.error(c.red(`Error: --now "${options.now}" is not a valid date. Use ISO format, e.g. --now 2026-03-04T14:00:00`));
            process.exit(1);
        }
        // Validate bar width
        if (isNaN(barLength) || barLength < 10 || barLength > 200) {
            console.warn(c.yellow('Warning: --width must be between 10 and 200. Using default 50.'));
            barLength = 50;
        }
        // ── Signature verification (once per token, cached for watch mode) ──────
        // 20-year clock tolerance: this is a debug tool — an expired token should still
        // report "signature valid"; expiry is shown separately on the timeline.
        const CLOCK_TOLERANCE = 630720000;
        const jwksCache = new Map();
        const resolveJwksUrl = async (payload) => {
            if (typeof options.jwks === 'string')
                return options.jwks;
            const iss = payload?.iss;
            if (!iss || typeof iss !== 'string') {
                throw new Error('token has no iss claim — pass the URL explicitly: --jwks <url>');
            }
            const base = iss.replace(/\/$/, '');
            try {
                const res = await fetch(`${base}/.well-known/openid-configuration`);
                if (res.ok) {
                    const cfg = await res.json();
                    if (cfg.jwks_uri)
                        return cfg.jwks_uri;
                }
            }
            catch { }
            return `${base}/.well-known/jwks.json`;
        };
        const verifySignature = async (token, payload) => {
            if (options.secret) {
                try {
                    const key = new TextEncoder().encode(options.secret);
                    const { protectedHeader } = await compactVerify(token, key);
                    return { valid: true, alg: protectedHeader.alg ?? null, error: null };
                }
                catch (e) {
                    const msg = e.message?.split('\n')[0] || 'verification failed';
                    return { valid: false, alg: null, error: msg };
                }
            }
            if (options.jwks !== undefined) {
                try {
                    const url = await resolveJwksUrl(payload);
                    let jwks = jwksCache.get(url);
                    if (!jwks) {
                        jwks = createRemoteJWKSet(new URL(url));
                        jwksCache.set(url, jwks);
                    }
                    const { protectedHeader } = await jwtVerify(token, jwks, { clockTolerance: CLOCK_TOLERANCE });
                    return { valid: true, alg: protectedHeader.alg ?? null, error: null };
                }
                catch (e) {
                    const msg = e.message?.split('\n')[0] || 'verification failed';
                    return { valid: false, alg: null, error: msg };
                }
            }
            return { valid: null, alg: null, error: null };
        };
        // ── Prepare all tokens (decode + verify once) ────────────────────────────
        const prepared = [];
        for (const { source, token } of allInputs) {
            let payload = null;
            let header = null;
            let decodeError = null;
            try {
                payload = decodeJwt(token);
                header = decodeProtectedHeader(token);
            }
            catch {
                decodeError = 'not a valid JWT — expected three base64url parts separated by dots (eyJ...xxx.yyy)';
                process.exitCode = 1; // fail in scripts, but keep processing remaining tokens
            }
            const sig = decodeError ? { valid: null, alg: null, error: null } : await verifySignature(token, payload);
            prepared.push({ source, token, payload, header, decodeError, sig });
        }
        // ── Shared formatting helpers ────────────────────────────────────────────
        const fmtTZ = (d) => {
            if (!d)
                return c.gray('not set');
            const base = format(d, 'yyyy-MM-dd HH:mm:ss');
            let tz = '';
            try {
                const tzStr = new Intl.DateTimeFormat(undefined, { timeZoneName: 'short' }).format(d);
                tz = tzStr.split(' ').pop() || '';
            }
            catch { }
            return tz ? `${base} ${tz}` : base;
        };
        const formatDuration = (minutes) => {
            const absMin = Math.abs(minutes);
            if (absMin >= 525600) {
                const years = Math.round(absMin / 525600);
                return `${years} year${years !== 1 ? 's' : ''}`;
            }
            else if (absMin >= 43200) {
                const months = Math.round(absMin / 43200);
                return `${months} month${months !== 1 ? 's' : ''}`;
            }
            else if (absMin >= 1440) {
                const days = Math.round(absMin / 1440);
                return `${days} day${days !== 1 ? 's' : ''}`;
            }
            else if (absMin >= 60) {
                const hours = Math.round(absMin / 60);
                return `${hours} hour${hours !== 1 ? 's' : ''}`;
            }
            else {
                return `${absMin} min`;
            }
        };
        const timeClaims = new Set(['iat', 'nbf', 'exp']);
        const fmtClaimValue = (v) => {
            const s = typeof v === 'object' ? JSON.stringify(v) : String(v);
            return s.length > 100 ? s.slice(0, 100) + '…' : s;
        };
        // ── Draw one token (pure output — safe to call repeatedly in watch mode) ─
        const drawToken = (p, index, now) => {
            if (index > 1) {
                console.log(c.dim('─'.repeat(40)));
            }
            console.log(c.bold.cyan(`Token ${index} (${p.source})`));
            if (p.decodeError) {
                console.log(c.red(`  ✗ ${p.decodeError}`));
                return;
            }
            const payload = p.payload;
            const iatDate = payload.iat != null ? fromUnixTime(payload.iat) : null;
            const nbfDate = payload.nbf != null ? fromUnixTime(payload.nbf) : null;
            const expDate = payload.exp != null ? fromUnixTime(payload.exp) : null;
            console.log(c.dim('─'.repeat(30)));
            // Header info
            if (p.header?.alg) {
                const kid = p.header.kid ? ` (kid: ${p.header.kid})` : '';
                console.log(c.cyan('Algorithm       : ') + `${p.header.alg}${kid}`);
            }
            // Time claims
            console.log(c.cyan('Issued (iat)    : ') + fmtTZ(iatDate));
            console.log(c.cyan('Not Before (nbf): ') + fmtTZ(nbfDate));
            console.log(c.cyan('Expires (exp)   : ') + (expDate ? fmtTZ(expDate) : c.red('MISSING – token never expires!')));
            console.log(c.cyan('Current time    : ') + fmtTZ(now));
            // Signature (verified once during prepare)
            if (p.sig.valid !== null) {
                const sigLine = p.sig.valid
                    ? c.green(`valid (${p.sig.alg ?? 'unknown'})`)
                    : c.red(`invalid (${p.sig.error})`);
                console.log(c.cyan('Signature check : ') + sigLine);
            }
            // Remaining payload claims (sub, iss, aud, scope, roles, ...)
            const otherClaims = Object.entries(payload).filter(([k]) => !timeClaims.has(k));
            if (otherClaims.length > 0) {
                console.log(c.dim('\nClaims:'));
                const pad = Math.min(12, Math.max(...otherClaims.map(([k]) => k.length)));
                for (const [k, v] of otherClaims) {
                    console.log(c.cyan(`  ${k.padEnd(pad)} : `) + fmtClaimValue(v));
                }
            }
            const startDate = iatDate || nbfDate;
            if (!expDate || !startDate) {
                console.log(c.yellow('\n⚠️  Cannot draw timeline: missing start (iat/nbf) or exp claim'));
                return;
            }
            const totalMinutes = differenceInMinutes(expDate, startDate);
            if (totalMinutes <= 0) {
                console.log(c.yellow('\n⚠️  Invalid timeline: exp ≤ start'));
                return;
            }
            const elapsedMinutes = differenceInMinutes(now, startDate);
            const progress = Math.max(0, Math.min(1, elapsedMinutes / totalMinutes));
            const filled = Math.round(progress * barLength);
            // Build bar
            let bar;
            if (elapsedMinutes <= 0) {
                bar = c.gray('─'.repeat(barLength));
            }
            else if (progress >= 1) {
                bar = c.red('█'.repeat(barLength));
            }
            else {
                bar = c.green('█'.repeat(filled)) + c.gray('─'.repeat(barLength - filled));
            }
            // Status with skew
            let statusText = '';
            let statusColor = c.white;
            const expSkewDate = new Date(expDate.getTime() + skewSeconds * 1000);
            const nbfSkewStart = nbfDate ? new Date(nbfDate.getTime() - skewSeconds * 1000) : startDate;
            const remainingSkew = Math.max(0, differenceInMinutes(expSkewDate, now));
            if (nbfSkewStart && now < nbfSkewStart) {
                const minsUntil = Math.abs(differenceInMinutes(now, nbfSkewStart));
                statusText = `Not yet valid • ~${formatDuration(minsUntil)} until active`;
                statusColor = c.yellow.bold;
            }
            else if (remainingSkew > 30) {
                statusText = `Valid • ~${formatDuration(remainingSkew)} remaining`;
                statusColor = c.green;
            }
            else if (remainingSkew > 0) {
                statusText = `Expiring soon • ${remainingSkew} min left`;
                statusColor = c.yellow.bold;
            }
            else {
                const minsAgo = Math.abs(differenceInMinutes(now, expSkewDate));
                statusText = `Expired ~${formatDuration(minsAgo)} ago`;
                statusColor = c.red.bold;
            }
            console.log(c.dim(`\nTimeline (${barLength} chars = full token lifetime):`));
            console.log(`  [${bar}]`);
            // Place each ^label under its real position on the bar (bar starts at column 3)
            let labelLine = '';
            const place = (pos, text) => {
                labelLine = labelLine.padEnd(Math.max(3 + pos, labelLine.length + (labelLine ? 1 : 0)));
                labelLine += text;
            };
            place(0, '^Issued');
            place(Math.min(filled, barLength - 1), '^Now');
            place(barLength, '^Expires');
            console.log(c.dim(labelLine));
            console.log(statusColor(`  ${statusText}`));
        };
        // ── JSON mode ────────────────────────────────────────────────────────────
        if (options.json) {
            const now = startNow;
            const results = [];
            for (const p of prepared) {
                if (p.decodeError) {
                    results.push({ source: p.source, error: 'not a valid JWT' });
                    continue;
                }
                const payload = p.payload;
                const iatDate = payload.iat != null ? fromUnixTime(payload.iat) : null;
                const nbfDate = payload.nbf != null ? fromUnixTime(payload.nbf) : null;
                const expDate = payload.exp != null ? fromUnixTime(payload.exp) : null;
                const startDate = iatDate || nbfDate;
                if (!expDate || !startDate) {
                    results.push({ source: p.source, error: 'missing start (iat/nbf) or exp claim' });
                    continue;
                }
                const totalMinutes = differenceInMinutes(expDate, startDate);
                if (totalMinutes <= 0) {
                    results.push({ source: p.source, error: 'invalid timeline: exp ≤ start' });
                    continue;
                }
                const elapsedMinutes = differenceInMinutes(now, startDate);
                const expSkewDate = new Date(expDate.getTime() + skewSeconds * 1000);
                const nbfSkewStart = nbfDate ? new Date(nbfDate.getTime() - skewSeconds * 1000) : startDate;
                const remainingSkew = Math.max(0, differenceInMinutes(expSkewDate, now));
                results.push({
                    source: p.source,
                    alg: p.header?.alg ?? null,
                    iat: payload.iat ?? null,
                    nbf: payload.nbf ?? null,
                    exp: payload.exp ?? null,
                    now: now.toISOString(),
                    start: startDate.toISOString(),
                    totalMinutes,
                    elapsedMinutes,
                    remainingMinutes: remainingSkew,
                    valid: (!nbfSkewStart || now >= nbfSkewStart) && now <= expSkewDate,
                    expiringSoon: remainingSkew > 0 && remainingSkew <= 30,
                    skewSeconds,
                    width: barLength,
                    signatureValid: p.sig.valid,
                    signatureAlg: p.sig.alg,
                    signatureError: p.sig.error,
                    payload,
                });
            }
            console.log(JSON.stringify(results, null, 2));
            return;
        }
        // ── Normal / watch rendering ─────────────────────────────────────────────
        const renderAll = (now) => {
            if (options.header !== false) {
                console.log(c.blue.dim(`jwt-timeline v${version}`));
                console.log(c.dim('─'.repeat(30)));
            }
            let tokenIndex = 1;
            for (const p of prepared) {
                drawToken(p, tokenIndex, now);
                tokenIndex++;
            }
            // Clock warning (once at end)
            if (Math.abs(differenceInMinutes(now, new Date())) > 300) {
                console.log(c.yellow('⚠️  Large clock difference detected – check system time'));
            }
        };
        if (options.watch) {
            if (options.now) {
                console.warn(c.yellow('Warning: --watch ignores --now (a frozen clock has nothing to watch).'));
            }
            const tick = () => {
                console.clear();
                renderAll(new Date());
                console.log(c.dim('\nWatching • updates every second • Ctrl+C to exit'));
            };
            tick();
            setInterval(tick, 1000);
            return; // keep process alive via the interval
        }
        renderAll(startNow);
    }
    catch (err) {
        console.error(c.red('Error: ') + (err.message?.includes('Invalid JWT') ? 'Invalid JWT format' : err.message));
        process.exit(1);
    }
});
program.parse();
