# Project Zeal

A comprehensive faith, wellness, and creator economy platform built with Next.js 16, React 19, and a modular monolith architecture.

## ✨ Features

- **Multi-Faith Consultation** – Astrologers, psychologists, tarot readers, healers, and coaches across all faiths
- **Instagram-Style Social** – Feed, explore, sparks, and chat
- **AI Astrologers** – 24/7 AI-powered consultations (3 free, 2 paid per category)
- **Per-Minute Billing** – Real-time billing for chat, voice, and video consultations
- **Spark Economy** – Earn Sparks through engagement, redeem for promotions
- **Real-Time Notifications** – WebSocket-powered notifications with click-to-redirect
- **Admin Dashboard** – Complete management for bookings, users, healers, and content
- **Video Calls** – LiveKit-powered video conferencing
- **Creator Marketplace** – Spark Bazaar for influencer promotions
- **Referral Program** – Earn Sparks by referring friends
- **Daily Quests** – Gamification with daily and weekly challenges

## 🏗️ Architecture

- **Monorepo**: Turborepo with npm workspaces
- **Frontend**: Next.js 16 App Router + React 19
- **Backend**: Fastify 5 + Prisma 7
- **Database**: PostgreSQL (Neon Serverless)
- **Cache**: Redis (Upstash)
- **Storage**: Cloudflare R2
- **Auth**: Clerk
- **Real-time**: Socket.io + Redis Pub/Sub
- **Video**: LiveKit
- **AI**: Zhipu AI + Agnes AI + Groq
- **Payments**: Razorpay

## 🚀 Quick Start

### Prerequisites
- Node.js 20+
- npm or pnpm

### Installation

\`\`\`bash
# Clone the repository
git clone https://github.com/your-org/zeal.git
cd zeal

# Install dependencies
npm install

# Set up environment variables
cp .env.example .env.local
# Fill in your variables

# Start development server
npm run dev
\`\`\`

### Workspaces

\`\`\`bash
# Web app (user-facing)
npm run dev --workspace=web

# Admin dashboard
npm run dev --workspace=admin

# API backend
npm run dev --workspace=api
\`\`\`

### Avatar storage

The authenticated web upload route uses Cloudflare R2 first and falls back to Supabase Storage when R2 cannot accept the write. Configure the backend in a development or staging project before testing uploads.

- **R2**. Set the server-only `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, and `R2_SECRET_ACCESS_KEY` from Cloudflare. Scope the S3 credentials to Object Read & Write on `R2_BUCKET_NAME`. The app signs requests to `https://<account-id>.r2.cloudflarestorage.com`. Set `R2_PUBLIC_URL` to the bucket's HTTPS public delivery domain. Avatar uploads verify the public URL with a HEAD request before returning it.
- **Supabase**. In the approved project's Storage dashboard, use the public `Zeal` bucket (or set `SUPABASE_STORAGE_BUCKET` / `NEXT_PUBLIC_SUPABASE_STORAGE_BUCKET` to another bucket). Set a file size limit of 5 MiB. The bucket is shared by the existing upload route, so any bucket-level MIME allowlist should account for the other supported uploads. Leave client INSERT, UPDATE, and DELETE access ungranted. The authenticated route uses the server-only `SUPABASE_SERVICE_ROLE_KEY` to upload into paths scoped to the signed-in user.
- **Verify**. Sign in with a test account, choose a JPEG, PNG, or WebP avatar, and save the profile. Open the returned image URL, confirm the object exists at `avatars/<test-user-id>/<generated-id>.<ext>` in the selected provider, and refresh the profile to check that the image persists.

## 📦 Deployment

\`\`\`bash
# Run production build
npm run build

# Build the merged web and admin Docker image from the repository root
docker build -f docker/web/Dockerfile -t zeal-web .
\`\`\`

The GitHub Actions **Deploy** workflow deploys the merged app to Vercel. The admin portal is served under `/admin`. Docker builds accept the public `NEXT_PUBLIC_*` settings as build arguments. Supply server credentials at runtime.

## 📁 Project Structure

\`\`\`
zeal/
├── apps/
│   ├── web/          # User-facing Next.js app
│   ├── admin/        # Admin dashboard
│   └── api/          # Fastify API backend
├── packages/
│   ├── types/        # Shared TypeScript types
│   ├── utils/        # Shared utilities
│   ├── ui/           # Shared UI components
│   └── database/     # Prisma client
├── docker/           # Docker configuration
├── scripts/          # Utility scripts
├── .github/          # GitHub Actions workflows
└── docs/             # Documentation
\`\`\`

## 🔧 Scripts

| Script | Description |
|--------|-------------|
| `npm run dev` | Start all workspaces in development mode |
| `npm run build` | Build all workspaces |
| `npm run lint` | Run linting |
| `npm run type-check` | Run TypeScript type checking |
| `npm test` | Run tests |
| `./scripts/audit.sh` | Run full project audit |
| `./scripts/health-check.sh` | Check service health |
| GitHub Actions **Deploy** | Deploy the merged app to Vercel |
| `./scripts/alerting.sh` | Run health checks and send alerts |

## 🛡️ Security

- Environment variables for secrets
- Clerk authentication with MFA
- Input validation with Zod
- Rate limiting on API routes
- Security headers (CSP, HSTS, XSS protection)
- SQL injection prevention (Prisma)
- HTTPS enforced

## 📖 API Routes

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/health` | Health check |
| GET | `/api/posts/feed` | Get feed posts |
| POST | `/api/posts/create` | Create a post |
| GET | `/api/explore/search` | Search consultants |
| GET | `/api/sparks/feed` | Get spark activities |
| GET | `/api/users/[userId]/profile` | Get user profile |
| POST | `/api/payments/create-order` | Create payment order |
| GET | `/api/bazaar/listings` | Get bazaar listings |
| GET | `/api/quests` | Get quests |
| POST | `/api/quests/[questId]/complete` | Complete a quest |

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing`)
3. Commit your changes (`git commit -m 'Add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing`)
5. Open a Pull Request

## 📄 License

MIT

## 🙏 Acknowledgements

- [Next.js](https://nextjs.org/)
- [React](https://react.dev/)
- [Clerk](https://clerk.com/)
- [LiveKit](https://livekit.io/)
- [shadcn/ui](https://ui.shadcn.com/)
- [Tailwind CSS](https://tailwindcss.com/)
- [Prisma](https://www.prisma.io/)
- [Razorpay](https://razorpay.com/)
- [Zhipu AI](https://zhipuai.cn/)
- [Agnes AI](https://agnes.ai/)
- [Groq](https://groq.com/)

## Local Super Admin diagnostics

### AI Consultant Training

Run `npm run dev -w web` after configuring `apps/web/.env.development.local` with
`AI_TRAINING_MODE=9l-supabase-v1` and development-project values for
`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (if set), and
`SUPABASE_SERVICE_ROLE_KEY`. Use keys from the same project and restart Next.js
after editing the file. Next.js inherits any missing connection settings from
`.env.local`, so setting only the training flag can target the wrong database. The development database must already have
`supabase/migrations/20261130000100_ai_training_persistence.sql` applied.
Sign in with a named account whose `public."User".role` is `SUPER_ADMIN`.

On the confirmed development database, run this read-only check before enabling
the flag. Each row should report `present = true`.

```sql
select object, present
from (values
  ('zeal_training.consultant', to_regclass('zeal_training.consultant') is not null),
  ('zeal_training.revision', to_regclass('zeal_training.revision') is not null),
  ('zeal_training.pointer', to_regclass('zeal_training.pointer') is not null),
  ('zeal_training.event', to_regclass('zeal_training.event') is not null),
  ('ai_training_snapshot', to_regprocedure('public.ai_training_snapshot(uuid,text,text)') is not null),
  ('ai_training_apply', to_regprocedure('public.ai_training_apply(uuid,text,integer,text,text,jsonb)') is not null)
) as required(object, present);
```

If any row is missing, have the development database owner approve and apply
the existing training migration through the project's migration workflow,
then rerun the check. For a local fixture without a database account, run
`node --test apps/web/tests/ai-training.test.mjs`.

`GET /api/admin/ai-training` loads the inventory or a consultant detail.
`POST` handles workspace actions. The optional `AI_TRAINING_LOCAL_PUBLICATION=9h-local-v1`
gate is only needed for local Worker publication and bundle actions.

### Admin realtime

For local connections, set `NEXT_PUBLIC_ADMIN_BUS_URL=http://localhost:8790`
in the web development environment. Use `ADMIN_BUS_URL` with the same value
if you also want local server-side ingest. The Worker needs its own development
Supabase URL and public key, a strong local `WS_TICKET_SECRET`, the `ADMIN_BUS`
Durable Object binding, and the `DB` D1 schema for metrics and event history.

Run `node --test apps/admin-realtime/scripts/local-websocket.test.mjs` for an
isolated Worker, Durable Object, and D1 check using a Supabase auth fixture.
