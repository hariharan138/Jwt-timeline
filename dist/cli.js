#!/usr/bin/env node
/**
 * jwt-timeline
 * Terminal tool to visualize JWT expiration timeline with bar, skew support, JSON mode, file/stdin input, and signature verification.
 *
 * Usage examples:
 *   jwt-timeline eyJ...                           # single token
 *   jwt-timeline token1 token2                     # multiple tokens
 *   jwt-timeline - < token.txt                     # stdin
 *   jwt-timeline --file access.txt                 # from file
 *   jwt-timeline --file access.txt --file refresh.txt  # multiple files
 *   jwt-timeline eyJ... --file refresh.txt         # mixed
 *   jwt-timeline --file token.txt --json           # JSON mode
 *   jwt-timeline eyJ... --secret mysecret123       # verify signature
 *   jwt-timeline eyJ... --now 2025-03-04T14:00:00 --skew 60 --width 80
 */
import { Command } from 'commander';
import { decodeJwt, compactVerify } from 'jose';
import { format, fromUnixTime, differenceInMinutes } from 'date-fns';
import chalk, { Chalk } from 'chalk';
import { readFileSync } from 'fs';
const program = new Command();
program
    .name('jwt-timeline')
    .description('Visualize JWT expiration timeline in your terminal')
    .version('0.1.0')
    .argument('[tokens...]', 'One or more JWT strings, or "-" to read from stdin (optional if using --file)')
    .option('--now <time>', 'Override current time (ISO string or timestamp for testing)')
    .option('--skew <seconds>', 'Clock skew tolerance in seconds', '30')
    .option('--width <n>', 'Bar width (characters)', '50')
    .option('--file <path...>', 'Read JWT from one or more file paths (can be repeated)')
    .option('--secret <key>', 'Verify signature using shared secret (HS* only)')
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
                allInputs.push({ source: 'stdin', token: data.trim().replace(/^["']|["']$/g, '') });
            }
            else if (t.trim()) {
                allInputs.push({ source: 'direct', token: t.trim() });
            }
        }
        // Collect from --file (supports multiple)
        if (options.file) {
            const files = Array.isArray(options.file) ? options.file : [options.file];
            for (const filePath of files) {
                try {
                    const content = readFileSync(filePath, 'utf8').trim().replace(/^["']|["']$/g, '');
                    allInputs.push({ source: `file:${filePath}`, token: content });
                }
                catch (e) {
                    console.error(c.red(`Error reading file ${filePath}: ${e.message}`));
                    process.exit(1);
                }
            }
        }
        if (allInputs.length === 0) {
            console.error(c.red('Error: No token provided. Use positional tokens, "-" for stdin, or --file <path> (multiple allowed)'));
            process.exit(1);
        }
        const skewSeconds = Number(options.skew) || 0;
        let barLength = Number(options.width) || 50;
        const now = options.now ? new Date(options.now) : new Date();
        // Validate bar width
        if (isNaN(barLength) || barLength < 10 || barLength > 200) {
            console.warn(c.yellow('Warning: --width must be between 10 and 200. Using default 50.'));
            barLength = 50;
        }
        // Format date with timezone (fallback to IST)
        const fmtTZ = (d) => {
            if (!d)
                return c.gray('not set');
            const base = format(d, 'yyyy-MM-dd HH:mm:ss');
            let tz = 'IST';
            try {
                const tzStr = new Intl.DateTimeFormat(undefined, { timeZoneName: 'short' }).format(d);
                tz = tzStr.split(' ').pop() || 'IST';
            }
            catch { }
            return `${base} ${tz}`;
        };
        // Helper: human-readable duration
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
        // Reusable function to process one token
        const processToken = async (source, token, index) => {
            if (index > 1) {
                console.log(c.dim('─'.repeat(40)));
            }
            console.log(c.bold.cyan(`Token ${index} (${source})`));
            const payload = decodeJwt(token);
            const iatDate = payload.iat ? fromUnixTime(payload.iat) : null;
            const nbfDate = payload.nbf ? fromUnixTime(payload.nbf) : null;
            const expDate = payload.exp ? fromUnixTime(payload.exp) : null;
            if (options.header !== false) {
                console.log(c.blue.dim('┌─────────────────────────────┐'));
                console.log(c.blue.dim('│     jwt timeline debug      │'));
                console.log(c.blue.dim('│          v0.1 · IST HH      │'));
                console.log(c.blue.dim('└─────────────────────────────┘'));
            }
            console.log(c.dim('─'.repeat(30)));
            // Claims
            console.log(c.cyan('Issued (iat)    : ') + fmtTZ(iatDate));
            console.log(c.cyan('Not Before (nbf): ') + fmtTZ(nbfDate));
            console.log(c.cyan('Expires (exp)   : ') + (expDate ? fmtTZ(expDate) : c.red('MISSING – token never expires!')));
            console.log(c.cyan('Current time    : ') + fmtTZ(now));
            // Signature verification (ignore exp/nbf/iat checks for debug tool)
            if (options.secret) {
                let sigLine;
                try {
                    const key = new TextEncoder().encode(options.secret);
                    const { protectedHeader } = await compactVerify(token, key);
                    sigLine = c.green(`valid (${protectedHeader.alg ?? 'unknown'})`);
                }
                catch (e) {
                    const msg = e.message?.split('\n')[0] || 'verification failed';
                    sigLine = c.red(`invalid (${msg})`);
                }
                console.log(c.cyan('Signature check  : ') + sigLine);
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
            // Dynamic label alignment
            const spaceToNow = Math.floor(barLength / 3);
            const spaceToExpires = barLength - spaceToNow - 6; // adjust for "Expires"
            console.log(c.dim('  ^Issued' +
                ' '.repeat(spaceToNow) +
                '^Now' +
                ' '.repeat(spaceToExpires) +
                '^Expires'));
            console.log(statusColor(`  ${statusText}`));
        };
        // JSON mode
        if (options.json) {
            const results = [];
            for (const { source, token } of allInputs) {
                const payload = decodeJwt(token);
                const iatDate = payload.iat ? fromUnixTime(payload.iat) : null;
                const nbfDate = payload.nbf ? fromUnixTime(payload.nbf) : null;
                const expDate = payload.exp ? fromUnixTime(payload.exp) : null;
                const startDate = iatDate || nbfDate;
                if (!expDate || !startDate) {
                    results.push({ source, error: 'missing start (iat/nbf) or exp claim' });
                    continue;
                }
                const totalMinutes = differenceInMinutes(expDate, startDate);
                if (totalMinutes <= 0) {
                    results.push({ source, error: 'invalid timeline: exp ≤ start' });
                    continue;
                }
                const elapsedMinutes = differenceInMinutes(now, startDate);
                const expSkewDate = new Date(expDate.getTime() + skewSeconds * 1000);
                const nbfSkewStart = nbfDate ? new Date(nbfDate.getTime() - skewSeconds * 1000) : startDate;
                const remainingSkew = Math.max(0, differenceInMinutes(expSkewDate, now));
                let signatureValid = null;
                let signatureAlg = null;
                let signatureError = null;
                if (options.secret) {
                    try {
                        const key = new TextEncoder().encode(options.secret);
                        const { protectedHeader } = await compactVerify(token, key);
                        signatureValid = true;
                        signatureAlg = protectedHeader.alg ?? null;
                    }
                    catch (e) {
                        signatureValid = false;
                        signatureError = e.message?.split('\n')[0] || 'verification failed';
                    }
                }
                results.push({
                    source,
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
                    signatureValid,
                    signatureAlg,
                    signatureError,
                });
            }
            console.log(JSON.stringify(results, null, 2));
            return;
        }
        // Normal view: process each token
        let tokenIndex = 1;
        for (const input of allInputs) {
            await processToken(input.source, input.token, tokenIndex);
            tokenIndex++;
        }
        // Clock warning (once at end)
        if (Math.abs(differenceInMinutes(now, new Date())) > 300) {
            console.log(c.yellow('⚠️  Large clock difference detected – check system time'));
        }
    }
    catch (err) {
        console.error(c.red('Error: ') + (err.message?.includes('Invalid JWT') ? 'Invalid JWT format' : err.message));
        process.exit(1);
    }
});
program.parse();
