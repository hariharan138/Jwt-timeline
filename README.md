# 🚀 jwt-timeline

<p align="center">
  <b>Visualize JWT expiration timelines directly in your terminal</b><br/>
  Debug JWTs visually with colored lifetime bars, skew handling, and signature verification.
</p>

<p align="center">
  <img src="https://img.shields.io/npm/v/jwt-timeline?color=blue" />
  <img src="https://img.shields.io/npm/dm/jwt-timeline?color=green" />
  <img src="https://img.shields.io/npm/l/jwt-timeline" />
  <img src="https://img.shields.io/node/v/jwt-timeline" />
</p>

---

Paste a JWT, instantly see where it is in its lifetime — no install needed:

```bash
npx jwt-timeline eyJhbGciOi...
```

```
Issued (iat)    : 2026-03-04 10:00:00 IST
Not Before (nbf): not set
Expires (exp)   : 2026-03-04 12:00:00 IST
Current time    : 2026-03-04 11:30:00 IST

Timeline (50 chars = full token lifetime):
  [██████████████████████████████████████─────────────]
   ^Issued                              ^Now          ^Expires
  Valid • ~30 min remaining
```

---

## ✨ Why jwt-timeline?

Debugging JWTs from logs is painful — copy token, paste into a website (⚠️ never paste production tokens into websites), squint at unix timestamps, do timezone math in your head.

`jwt-timeline` decodes locally and shows you:

* 📅 Issued time (`iat`), ⏳ not-before (`nbf`), 🕒 expiration (`exp`) — as human dates in your timezone
* 🪪 All payload claims (`sub`, `iss`, `aud`, `scope`, roles, …) decoded and printed
* 📊 Visual lifetime progress bar, with live `--watch` countdown mode
* 🟢 Valid / 🟡 Expiring / 🔴 Expired status at a glance
* 🔐 Signature verification — HS256/384/512 via `--secret`, RS/ES via `--jwks` (works with Auth0, Cognito, Keycloak, …)
* 📋 Paste-friendly: `Bearer eyJ...` and full `Authorization:` headers accepted as-is
* 🧪 Clock skew testing with `--skew` and `--now`
* 🤖 `--json` mode for CI pipelines

---

# 📦 Installation

```bash
npm install -g jwt-timeline    # global install
npx jwt-timeline <jwt>         # or run without installing
```

> Requires Node.js 18+

---

# 🚀 Usage

## 🔹 Single Token

```bash
jwt-timeline <jwt>
```

## 🔹 Multiple Tokens

```bash
jwt-timeline <jwt1> <jwt2>
```

## 🔹 Read From File

```bash
jwt-timeline --file access.txt
```

Multiple files:

```bash
jwt-timeline --file access.txt --file refresh.txt
```

## 🔹 Read From STDIN

```bash
cat token.txt | jwt-timeline -
```

## 🔹 Override Current Time (Testing)

```bash
jwt-timeline <jwt> --now 2025-03-04T14:00:00
```

## 🔹 Adjust Clock Skew & Width

```bash
jwt-timeline <jwt> --skew 60 --width 80
```

---

# 🔐 Signature Verification

### Shared secret (HS256 / HS384 / HS512)

```bash
jwt-timeline --file token.txt --secret mysecret
```

### Public key via JWKS (RS256 / ES256 / …)

Works with Auth0, Cognito, Keycloak, and any OIDC provider:

```bash
# Auto-discover the JWKS from the token's iss claim
jwt-timeline <jwt> --jwks

# Or pass the JWKS URL explicitly
jwt-timeline <jwt> --jwks https://your-tenant.auth0.com/.well-known/jwks.json
```

Example output:

```
Signature check : valid (RS256)
```

An **expired token with a correct signature still shows `valid`** — expiry is
reported separately on the timeline, so you can tell "expired" apart from "forged".

---

# ⏱ Watch Mode

Live countdown that re-renders every second — watch your token expire in real time:

```bash
jwt-timeline <jwt> --watch
```

---

# 🎨 Status Colors

| Color     | Meaning                       |
| --------- | ----------------------------- |
| 🟢 Green  | Token valid                   |
| 🟡 Yellow | Expiring soon / Not yet valid |
| 🔴 Red    | Expired                       |

---

# 🧾 JSON Mode (For Automation / CI)

```bash
jwt-timeline --file token.txt --json
```

Example:

```json
[
  {
    "source": "file:token.txt",
    "iat": 1740998400,
    "nbf": null,
    "exp": 1741005600,
    "valid": true,
    "expiringSoon": true,
    "signatureValid": true
  }
]
```

---

# ⚙️ CLI Options

| Option             | Description                                | Default     |
| ------------------ | ------------------------------------------ | ----------- |
| `--file <path...>` | Read JWT from file(s)                      | —           |
| `--json`           | Output structured JSON                     | false       |
| `--watch`          | Live-update every second                   | false       |
| `--now <time>`     | Override current time                      | system time |
| `--skew <seconds>` | Clock skew tolerance                       | 30          |
| `--width <n>`      | Timeline width (10–200)                    | 50          |
| `--secret <key>`   | Verify signature (HS*)                     | —           |
| `--jwks [url]`     | Verify via JWKS (RS/ES); URL auto-discovered from `iss` if omitted | — |

---

# 💡 Use Cases

* Debugging authentication issues
* Comparing access vs refresh tokens
* Diagnosing clock drift
* CI validation checks
* Security auditing
* Teaching JWT lifecycle visually

---

# 👤 Author

**Hari Haran S**
Software Engineer | Backend & DevTools Builder
GitHub: [https://github.com/hariharan138](https://github.com/hariharan138)

---

# 📝 License

MIT © 2026 Hari Haran
