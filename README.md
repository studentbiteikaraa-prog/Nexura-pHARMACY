# Pharmacy ERP & POS (`pharmacy-erp`)

Monorepo built with **React + TypeScript + Vite + Tailwind CSS + shadcn/ui** (`apps/web`), **Node.js + Express + TypeScript + Zod + Prisma + PostgreSQL** (`apps/api`), and **Shared Types & Validation** (`packages/shared`).

## Local Setup & Run Commands

1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Configure environment:**
   Copy `.env.example` to `.env` and set your PostgreSQL `DATABASE_URL` and strong `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` values:
   ```bash
   cp .env.example .env
   ```
3. **Generate Prisma client & build shared package:**
   ```bash
   npm run prisma:generate
   npm run build --workspace=@pharmacy-erp/shared
   ```
4. **Run development servers (API on `:4000`, Web on `:5173`):**
   ```bash
   npm run dev
   ```
   Or individually:
   ```bash
   npm run dev:api
   npm run dev:web
   ```
5. **Verification commands:**
   ```bash
   npm run typecheck
   npm run lint
   npm run format:check
   npm run build
   ```
6. **Health check endpoints:**
   - Liveness: `GET http://localhost:4000/health`
   - API + PostgreSQL readiness: `GET http://localhost:4000/api/v1/health`
