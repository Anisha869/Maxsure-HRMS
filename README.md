# NexusHRMS — Complete Enterprise Human Resource Management System

A production-ready, multi-tenant, modular HRMS covering the complete employee lifecycle from **Recruitment to Exit**.

## Architecture Overview

```text
nexus-hrms/
├── apps/
│   ├── api/                 # NestJS REST API (TypeScript, Prisma, JWT/RBAC, Redis, S3, Swagger)
│   │   ├── prisma/
│   │   │   ├── schema.prisma   # Normalized PostgreSQL multi-tenant schema (50+ models)
│   │   │   └── seed.ts         # Realistic demo company, 7 roles, full lifecycle seed data
│   │   └── src/
│   │       ├── common/         # Guards, decorators, filters, interceptors, crypto, pagination
│   │       ├── config/         # Environment & statutory defaults
│   │       ├── prisma/         # Global PrismaService
│   │       ├── modules/
│   │       │   ├── auth/          # JWT + refresh token rotation + RBAC + tenant context
│   │       │   ├── storage/       # AWS S3 / MinIO presigned URLs + local fallback
│   │       │   ├── cache/         # Redis cache/queue service with graceful fallback
│   │       │   ├── audit/         # Immutable sensitive action audit trail
│   │       │   ├── organization/  # Companies, branches, departments, designations, org chart
│   │       │   ├── recruitment/   # Requisitions, approvals, candidates, AI screening, interviews, offers
│   │       │   ├── onboarding/    # Records, checklists, docs, verification, ID generation, activation
│   │       │   ├── employees/     # Profiles, contacts, history, transfers, promotions, assets
│   │       │   ├── attendance/    # Check-in/out, shifts, overtime, anomalies, corrections, holidays
│   │       │   ├── leave/         # Leave types, balances, multi-level approvals, team calendar
│   │       │   ├── payroll/       # Indian statutory rules (PF/ESI/PT/TDS), runs, payslips, bank CSV
│   │       │   ├── performance/   # KRA/KPI, goals, reviews, peer feedback, appraisals, PIPs
│   │       │   ├── learning/      # Induction, policies, courses, sessions, assessments, skill matrix
│   │       │   ├── exit/          # Resignations, clearances, asset returns, F&F settlement, letters
│   │       │   ├── analytics/     # Live KPIs, pipeline, turnover, attendance, payroll, CSV/XLSX exports
│   │       │   ├── ai/            # Explainable resume screening, course recs, HR policy assistant
│   │       │   └── engagement/    # Notifications, tasks, workflows, kudos, pulse surveys, announcements
│   │       └── main.ts         # NestJS bootstrap + Swagger (/api/docs) + Helmet + CORS + Validation
│   └── web/                 # Next.js App Router (TypeScript, Tailwind CSS, shadcn/ui, Recharts)
│       └── src/
│           ├── app/            # Login + protected (dashboard) layout & all module pages
│           ├── components/     # Reusable shadcn/ui primitives, sidebar, topbar, charts, tables, modals
│           ├── lib/            # API client (auto refresh), auth context, formatters, Zod schemas
│           └── types/          # Shared TypeScript interfaces
├── docs/
│   ├── ARCHITECTURE.md      # System design, ER diagram, lifecycle flows, security & roadmap
│   └── API.md               # REST API endpoint reference
├── docker-compose.yml       # PostgreSQL 16 + Redis 7 + MinIO (S3-compatible)
├── .env.example             # Safe environment template
└── package.json             # Root helper scripts
```

## Quick Start

### 1. Prerequisites
- Node.js 20+ (tested on v22.14.0)
- Docker Desktop (for PostgreSQL, Redis, MinIO) **or** local PostgreSQL 15+

### 2. Start Infrastructure
```bash
cp .env.example .env
docker compose up -d
```
Services started:
- PostgreSQL: `localhost:5432`
- Redis: `localhost:6379`
- MinIO S3 API: `localhost:9000` (Console: `http://localhost:9001`)

### 3. Install & Setup Backend (`apps/api`)
```bash
cd apps/api
cp .env.example .env
npm install
npx prisma generate
npx prisma db push
npm run db:seed
npm run start:dev
```
Backend runs at `http://localhost:4000/api/v1` and Swagger docs at `http://localhost:4000/api/docs`.

### 4. Install & Setup Frontend (`apps/web`)
```bash
cd apps/web
cp .env.example .env.local
npm install
npm run dev
```
Frontend runs at `http://localhost:3000`.

### 5. Demo Accounts (Password for all: `Hrms@2026!`)
| Role | Email | Access Highlights |
| --- | --- | --- |
| Super Admin | `superadmin@nexushrms.in` | Full system, tenant config, statutory rules, RBAC, audit logs |
| HR Admin | `hr@nexushrms.in` | Full HR operations across recruitment → exit & analytics |
| Department Manager | `manager@nexushrms.in` | Team management, hiring requests, leave approvals, reviews |
| Employee | `employee@nexushrms.in` | Self-service profile, clock in/out, leave, payslips, L&D, kudos |
| Interviewer | `interviewer@nexushrms.in` | Assigned interviews, candidate screening notes, feedback forms |
| IT Team | `it@nexushrms.in` | IT asset inventory, onboarding access requests, exit IT clearance |
| Finance Team | `finance@nexushrms.in` | Payroll runs, payslips, bank exports, F&F settlement clearance |

> **AI Governance Notice:** All AI features (resume screening, course recommendations, and HR Assistant) are strictly advisory and explainable. They **never** automatically make hiring, promotion, compensation, or termination decisions.

## Running Tests & Builds
```bash
npm run test:api
npm run build:api
npm run build:web
```
