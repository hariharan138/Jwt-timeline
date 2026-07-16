# 🚀 JWT Timeline (jwt-timeline)

<p align="center">
  <b>The JWT Timeline CLI for visualizing JWT expiration, validating signatures, and debugging JSON Web Tokens directly in your terminal.</b><br/>
  Visualize token lifetime, verify signatures, inspect claims, and debug authentication without leaving your terminal.
</p>

<p align="center">
  <img src="https://img.shields.io/npm/v/jwt-timeline?color=blue" alt="npm version" />
  <img src="https://img.shields.io/npm/dm/jwt-timeline?color=green" alt="npm downloads" />
  <img src="https://img.shields.io/npm/l/jwt-timeline" alt="license" />
  <img src="https://img.shields.io/node/v/jwt-timeline" alt="node version" />
</p>

---

# JWT Timeline CLI

**JWT Timeline** (`jwt-timeline`) is an open-source Node.js CLI tool for inspecting, visualizing, and debugging JSON Web Tokens (JWTs).

Instead of copying JWTs into online decoders, **JWT Timeline** lets you inspect tokens locally and securely from your terminal. It displays a visual expiration timeline, decodes payload claims, verifies signatures, supports JWKS, and provides live countdowns so you can immediately understand a token's lifecycle.

It works with authentication providers including:

* Auth0
* AWS Cognito
* Keycloak
* Okta
* Azure AD
* Firebase Authentication
* Any OpenID Connect (OIDC) provider
* Any JWT using HS256, HS384, HS512, RS256, ES256, and other supported algorithms

---

# ✨ Why JWT Timeline?

Debugging JWTs from logs is frustrating.

Developers often have to:

* Copy JWTs into browser-based decoders
* Convert Unix timestamps manually
* Figure out timezone differences
* Calculate expiration times
* Guess whether a token is expired or simply invalid

**JWT Timeline** solves all of that directly inside your terminal.

It decodes JWTs locally, never uploads your token, and gives you an instant visual representation of the token's lifetime.

---

# 📦 Installation

```bash
npm install -g jwt-timeline
```

or run instantly:

```bash
npx jwt-timeline <jwt>
```

**Requires Node.js 18 or later.**

---

# 🚀 Quick Start

Paste any JWT:

```bash
npx jwt-timeline eyJhbGciOi...
```

Example output:

```
Issued (iat)    : 2026-03-04 10:00:00 IST
Not Before (nbf): not set
Expires (exp)   : 2026-03-04 12:00:00 IST
Current time    : 2026-03-04 11:30:00 IST

Timeline (50 chars = full token lifetime):

[██████████████████████████████████████─────────────]

 ^Issued                          ^Now          ^Expires

Valid • ~30 min remaining
```

---

# ✨ Features

* 📊 Visual JWT Timeline
* 🔐 JWT Signature Verification
* 🕒 JWT Expiration Checker
* 📅 Human-readable timestamps
* 🪪 Payload claim viewer
* 🔄 Live countdown mode
* 📋 Bearer token support
* 📂 File input support
* 📥 STDIN support
* 🧪 Clock skew simulation
* 🤖 JSON output for automation
* ⚡ Fast local decoding
* 🔒 No token uploads
* 🌍 Local timezone support

---

# 🔍 Inspect JWT Claims

JWT Timeline automatically displays:

* iat (Issued At)
* nbf (Not Before)
* exp (Expiration)
* iss
* sub
* aud
* jti
* scope
* roles
* custom claims

along with every other payload claim contained inside your JWT.

---

# 📊 Visual JWT Timeline

See exactly where your token is in its lifecycle.

```
Issued                                    Expires

███████████████████████──────────────

                 ↑
                Now
```

Instantly determine whether a token is:

* 🟢 Valid
* 🟡 Expiring Soon
* 🔴 Expired
* 🔵 Not Yet Valid

---

# 🚀 Usage

## Inspect a JWT

```bash
jwt-timeline <jwt>
```

---

## Inspect Multiple Tokens

```bash
jwt-timeline access.jwt refresh.jwt
```

---

## Read JWT From File

```bash
jwt-timeline --file access.txt
```

Multiple files:

```bash
jwt-timeline --file access.txt --file refresh.txt
```

---

## Read JWT From STDIN

```bash
cat token.txt | jwt-timeline -
```

---

## Override Current Time

Useful for testing expiration.

```bash
jwt-timeline <jwt> --now 2026-03-04T14:00:00
```

---

## Adjust Clock Skew

```bash
jwt-timeline <jwt> --skew 60
```

---

## Change Timeline Width

```bash
jwt-timeline <jwt> --width 80
```

---

# 🔐 JWT Signature Verification

JWT Timeline supports signature verification.

## HS256 / HS384 / HS512

```bash
jwt-timeline --file token.txt --secret mysecret
```

---

## RS256 / ES256 / JWKS

Automatically discover JWKS:

```bash
jwt-timeline <jwt> --jwks
```

Specify the JWKS URL manually:

```bash
jwt-timeline <jwt> --jwks https://your-domain/.well-known/jwks.json
```

Example:

```
Signature check : valid (RS256)
```

A token can have a valid signature but still be expired.

JWT Timeline reports signature validation and expiration separately so you immediately know whether the token is:

* Expired
* Forged
* Not yet valid
* Fully valid

---

# ⏱ Watch Mode

Watch a token expire in real time.

```bash
jwt-timeline <jwt> --watch
```

The timeline automatically refreshes every second.

---

# 🧾 JSON Output

Perfect for automation and CI/CD pipelines.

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

| Option             | Description           | Default     |
| ------------------ | --------------------- | ----------- |
| `--file <path...>` | Read JWT from file(s) | —           |
| `--json`           | Output JSON           | false       |
| `--watch`          | Live countdown        | false       |
| `--now <time>`     | Override current time | System time |
| `--skew <seconds>` | Clock skew tolerance  | 30          |
| `--width <number>` | Timeline width        | 50          |
| `--secret <key>`   | Verify HS algorithms  | —           |
| `--jwks [url]`     | Verify RS/ES via JWKS | —           |

---

# 🎨 Status Colors

| Color     | Meaning       |
| --------- | ------------- |
| 🟢 Green  | Token Valid   |
| 🟡 Yellow | Expiring Soon |
| 🔵 Blue   | Not Yet Valid |
| 🔴 Red    | Expired       |

---

# 💡 Common Use Cases

* Debug JWT authentication
* Compare Access vs Refresh Tokens
* Verify JWT signatures
* Inspect JWT payload claims
* Diagnose authentication failures
* Detect clock drift
* Validate JWTs inside CI/CD pipelines
* Debug Auth0 tokens
* Debug AWS Cognito tokens
* Debug Keycloak authentication
* Security auditing
* Teaching JWT lifecycles

---

# 🤔 Why JWT Timeline Instead of jwt.io?

JWT Timeline is designed for developers who prefer working inside the terminal.

| JWT Timeline             | Browser-based JWT Decoders   |
| ------------------------ | ---------------------------- |
| ✅ Local decoding         | May require uploading tokens |
| ✅ Visual timeline        | No timeline                  |
| ✅ Signature verification | Limited                      |
| ✅ Watch mode             | No                           |
| ✅ CI integration         | No                           |
| ✅ Terminal friendly      | No                           |
| ✅ Clock skew testing     | Rare                         |

For production environments, avoiding third-party websites for sensitive tokens is a safer workflow.

---

# ❓ Frequently Asked Questions

## What is JWT Timeline?

JWT Timeline is a command-line tool that visualizes JWT lifetimes and helps developers debug authentication tokens.

---

## Does JWT Timeline verify JWT signatures?

Yes.

It supports:

* HS256
* HS384
* HS512
* RS256
* ES256
* JWKS

---

## Does JWT Timeline upload my tokens?

No.

JWT Timeline performs decoding locally on your machine.

Your JWTs remain private.

---

## Can I use JWT Timeline in CI/CD?

Yes.

Use JSON output:

```bash
jwt-timeline --json
```

to integrate with automated pipelines.

---

# 🛣 Roadmap

Future improvements may include:

* Token comparison view
* Timeline export
* Interactive TUI mode
* Batch validation
* Color themes
* Plugin support
* GitHub Actions integration

---

# 👤 Author

**Hari Haran S**

Software Engineer • Backend Developer • DevTools Builder

GitHub: https://github.com/hariharan138

---

# 📄 License

MIT License © 2026 Hari Haran

---

# 🏷 Keywords

JWT Timeline, jwt-timeline, JWT CLI, JWT Visualizer, JWT Expiration Checker, JWT Debugger, JWT Decoder, JWT Signature Verification, JWT Inspector, JWT Authentication, JSON Web Token CLI, Node.js JWT Tool, Auth0 JWT, Cognito JWT, Keycloak JWT, OIDC CLI, Terminal JWT Tool.
