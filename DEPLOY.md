# Free deployment on Vercel + Neon

[English](DEPLOY.md) · [Español](DEPLOY.es.md)

Meant for a portfolio: $0, no credit card and no expiry.

- **Vercel (Hobby plan)** serves the web app and the API. The plan is for personal, non-commercial use only.
- **Neon (Free plan)** is the PostgreSQL database. It suspends after a few minutes without use and wakes up on its own in under a second, without losing data.

The repository already includes the configuration (`vercel.json` and `api/index.js`), so no code changes are needed.

## 1. Neon: copy the connection string

1. In [console.neon.tech](https://console.neon.tech) open your project and click **Connect**.
2. Turn on **Connection pooling** (the host contains `-pooler`). It is the recommended option for serverless functions.
3. Copy the string. It looks like: `postgresql://user:password@ep-xxxx-pooler.region.aws.neon.tech/neondb?sslmode=require`

You do not need to run `neon init` or `neon deploy`. Those commands connect an app on your computer. Quorum creates its tables by itself the first time it starts.

> The string contains the database password. Paste it only into Vercel; do not commit it or share it.

## 2. Vercel: environment variables

In your Vercel project go to **Settings → Environment Variables** and add the three required ones:

| Variable | Value |
|---|---|
| `DATABASE_URL` | The Neon string from step 1 |
| `JWT_SECRET` | A long random string |
| `CODE_PEPPER` | Another long random string, different from the previous one |

To generate each secret, run this in a terminal (once per secret):

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

> **Keep a copy of `CODE_PEPPER`.** If it changes or is lost, voting codes that were already issued stop working.

Optional:

| Variable | What for |
|---|---|
| `OPERATOR_NAME`, `CONTACT_EMAIL` | Shown on the privacy and terms pages. |
| `SMTP_URL`, `MAIL_FROM` | Enable email (password recovery, sending codes). Without them the app still works, but the UI hides those options. |
| `APP_URL` | Only if you use a custom domain. Otherwise the Vercel production URL is used. |

As an alternative to step 1 and `DATABASE_URL`, you can install the Neon integration from the Vercel **Marketplace**. It creates the variable for you (Quorum accepts `DATABASE_URL` or `POSTGRES_URL`).

## 3. Vercel project settings

In **Settings → Build and Deployment**:

- **Root Directory**: empty (the repository root).
- **Framework Preset**: *Other*. The install, build and output commands come from `vercel.json`, so you can leave those fields without overrides.

## 4. Deploy and check

1. In **Deployments**, open the latest one and click **Redeploy**. New variables only apply to a new deployment.
2. Open `https://YOUR-PROJECT.vercel.app/api/health`. It should answer something like `{"ok":true,"db":"postgres",...}`.
3. If it answers an error with `server_not_configured`, the message says exactly which variable is missing or whether the database connection failed.

## What changes compared to a regular server

- **Live turnout.** Updates every 5 seconds instead of instantly.
- **First visit after a while without use.** The first request takes a bit longer while Neon and the function wake up.
- **Failed-attempt limit.** It is counted per function instance, so it is less strict than on a single server. That is fine for a portfolio; for a real election use your own server (see `docker-compose.yml`).

## Checking it before pushing (optional)

GitHub CI already does this on every push. To repeat it on your computer:

```bash
npm ci
mkdir -p .vercel && echo '{"projectId":"local","orgId":"local","settings":{"framework":null}}' > .vercel/project.json
npx vercel build --yes
cp -rL .vercel/output/functions/api/index.func /tmp/func
FUNC_DIR=/tmp/func SMOKE_CMD="node scripts/vercel-harness.mjs" npm run smoke -w @quorum/api
```
