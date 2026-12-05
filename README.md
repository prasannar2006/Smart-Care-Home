# Smart Care Home

Role-based care-home management system. This increment delivers the admin sign-in, protected admin dashboard, and working user, resident, room, overview, and audit-log APIs.

## Stack

- React + TypeScript + Vite frontend
- Node.js + Express + TypeScript REST API
- PostgreSQL + Prisma ORM
- JWT sessions, bcrypt password hashing, Zod request validation

## Start locally

Requirements: Node.js 20+, npm, and Docker Desktop (for the local PostgreSQL service).

1. Copy `.env.example` to `backend/.env`.
2. Start the database with `docker compose up -d db`.
3. Install packages from the repository root: `npm install`.
4. Create the database tables and sample records:

   ```sh
   npm run db:generate
   npm run db:migrate
   npm run db:seed
   ```

5. Start the API and frontend with `npm run dev`.
6. Open <http://localhost:5173>.

To inspect the PostgreSQL tables and records in a browser, run `npm run db:studio` in another terminal and open <http://localhost:5555>.

Seeded local administrator: `admin@smartcarehome.local` / `ChangeMe123!`. Change this password before using any shared or deployed environment. All seed data is fictional.

After signing in, choose **Change password** under your name at the bottom of the sidebar. Enter the current password and a new password of at least 8 characters. The seed command only creates the initial admin; running it again does not reset an existing password.

## Admin increment

- Admin login and authenticated session restoration
- Overview metrics, resident attention list, activity, and quick links
- Resident create, edit, search, and archive
- Staff account create, edit, role assignment, and activate/deactivate
- Room create, edit, and delete (occupied rooms are protected)
- Audit trail for administrative changes
- Server-side admin-only access control on protected routes

The project proposal describes the complete later system as well; doctor, nurse, resident, and family portals plus clinical workflows are intentionally outside this admin increment.

## API

The API runs on port 4000. Login is `POST /api/auth/login`; protected admin endpoints are under `/api/admin`. The frontend sends the JWT as a bearer token. `GET /api/health` reports API availability.

This is an academic prototype. Do not enter real resident/medical data or expose it to the public internet. Configure a strong `JWT_SECRET`, HTTPS, backups, and deployment-specific secrets before any shared deployment.
