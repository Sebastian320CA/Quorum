# Quorum

[English](README.md) · [Español](README.es.md) · ![CI](https://github.com/Sebastian320CA/Quorum/actions/workflows/ci.yml/badge.svg)

A voting platform for any organization: universities, companies, boards, collectives.
The organizer creates the election, receives **one unique code per voter**, and the polls open and close on their own.
**While the polls are open nobody can see who is ahead**, not even the organizer.

- Frontend: React + TypeScript (Vite)
- Backend: Node + Express + TypeScript
- Database: PostgreSQL (in development, with no `DATABASE_URL`, it uses PGlite, an embedded PostgreSQL)
- Languages: English and Spanish, with a switcher in the header (the choice is remembered; the default follows the browser)

## What it does

| Role | Flow |
|---|---|
| **Organizer** | Signs up, creates an election with **one or more positions** (each with its own candidates), sets the opening and closing times and gets the codes. Can hand them out (copy, CSV, print cut-out cards) or **email one unique code to each voter**. |
| **Voter** | Enters their code, sees the countdown, picks a candidate (or a blank vote) **for every position**, confirms and gets a receipt. |
| **Public** | With the link, anyone sees the live countdown, the turnout and, once closed, the results and an **official PDF report**. |

Other features: password recovery by email, privacy policy and terms pages, ES/EN everywhere (UI, API errors, emails and PDF).

## How the vote is protected

- **One code, one vote.** The code is marked as used with an atomic update, so two simultaneous requests cannot spend it twice.
- **Secret ballot.** The database only stores an HMAC of each code. A ballot stores no code, no timestamp and nothing that links it to a person.
- **Sealed results.** The API answers 403 to `/results` until the election closes. The server decides this, not the UI.
- **Automatic closing.** The state is computed from the dates (scheduled, open, closed). No scheduled job is needed.
- **Chained audit log.** Every event stores the hash of the previous one. If someone edits or deletes a record, the dashboard flags the chain as tampered. When the election closes, the final tally is sealed in the chain, and the PDF report includes the final fingerprint.
- **Receipt.** Every voter gets a receipt. After closing they can check that their vote was counted without revealing who they voted for.
- **Emails are not stored.** When codes are sent by email, the addresses only live in memory during the request. A code that could not be delivered is discarded so it does not inflate the voter roll.
- **Account safety.** Passwords are bcrypt hashes. Recovery links are single-use, valid for 1 hour, stored only as hashes, and using one signs out every open session. The "forgot password" answer is identical whether or not the email exists.
- **Brute force.** Failed code and login attempts are rate limited per IP. Codes have 12 characters (about 59 bits).

Known limits: if an organizer gives two codes to the same person, the system cannot detect it. This is a practice and portfolio project. A real, official election needs an external security audit.

## Languages

The UI is available in English and Spanish. The switcher (ES / EN) is in the header. The API also answers in the language the
client asks for: the web app sends it in the `X-Lang` header, and `Accept-Language` is used as a fallback. To add a language:

1. Add a catalog next to `apps/web/src/i18n/es.ts` and `en.ts`, and register it in `i18n/index.tsx` and `i18n/lang.ts`.
2. Add the matching messages in `apps/api/src/i18n.ts`, and the email and PDF texts in `apps/api/src/lib/mail.ts` and `report.ts`.

## Development

Requires Node 20 or newer.

```bash
npm install
npm run dev        # API on :4000 and web on http://localhost:5173
```

Without `DATABASE_URL`, data is stored in `apps/api/.data/` (ignored by git). To use PostgreSQL:

```bash
export DATABASE_URL=postgres://user:password@localhost:5432/quorum
npm run dev
```

Without `SMTP_URL`, in development, emails (password recovery, codes) are printed to the API console so you can test the links.

### Tests

```bash
npm run typecheck
npm run smoke -w @quorum/api     # end-to-end: starts the API and walks through the main flows
```

The smoke test uses PGlite by default; set `DATABASE_URL` to run it against PostgreSQL. GitHub Actions runs the typecheck, the
build, the smoke test against a real PostgreSQL service, and a Docker build on every push (`.github/workflows/ci.yml`).

## Production

### Free on Vercel + Neon (portfolio)

Step-by-step guide: [DEPLOY.md](DEPLOY.md).

### Docker

```bash
cp .env.example .env   # change the secrets (openssl rand -hex 48) and set APP_URL
docker compose up --build
# http://localhost:3000
```

### Without Docker

```bash
npm ci
npm run build
NODE_ENV=production DATABASE_URL=... JWT_SECRET=... CODE_PEPPER=... npm start
```

Existing databases from the single-position version are migrated automatically on startup.

| Variable | Description |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string. |
| `JWT_SECRET` | Signs the organizer sessions (required in production). |
| `CODE_PEPPER` | Secret used to hash codes and receipts (required). **Do not change it** after issuing codes. |
| `APP_URL` | Public URL of the site, used in email links (required if `SMTP_URL` is set). |
| `SMTP_URL` | SMTP connection, e.g. `smtps://user:pass@smtp.example.com:465`. Without it, in production, email features are disabled (the UI hides them). |
| `MAIL_FROM` | Sender, e.g. `Quorum <no-reply@example.com>`. |
| `OPERATOR_NAME`, `CONTACT_EMAIL` | Shown on the privacy and terms pages. |
| `COOKIE_SECURE` | `true` when served over HTTPS (enables the `Secure` cookie and HSTS). |
| `TRUST_PROXY` | Number of trusted proxies (so the per-IP rate limit sees the real client IP). |
| `PORT` | Port, 4000 by default. |

### Before going live

- Use HTTPS and set `COOKIE_SECURE=true`, `TRUST_PROXY=1` and `APP_URL`.
- Back up the database and keep a copy of `CODE_PEPPER` (without it, issued codes stop working).
- **Review the legal pages.** `Privacy policy` and `Terms of use` are general templates that describe what the software does.
  They are not legal advice: adapt them to your jurisdiction and your organization, and fill in `OPERATOR_NAME` and `CONTACT_EMAIL`.
  The text lives in `apps/web/src/i18n/es.ts` and `en.ts` (keys `privacy.*` and `terms.*`).
- The PDF report uses standard PDF fonts, which cover Latin-1 (English, Spanish and most Western European names). Characters
  outside that range are printed as `?`.

## Project layout

```
Quorum/
├── apps/
│   ├── api/        # Express + PostgreSQL (routes, audit log, codes, mail, PDF)
│   └── web/        # React: landing, election page, ballot and dashboard
├── packages/
│   └── shared/     # shared types and helpers
└── .github/workflows/ci.yml
```

## Credits

Visual style inspired by a space mission control room. No NASA models or textures are used. If any are added, they must be
lightweight `.glb` files and be credited here with name, URL and license.

License: MIT.
