# Smart Care Home

Role-based care-home management system. The current web increment includes Admin, Doctor, and Nursing Manager workspaces. Resident and family experiences are planned for the mobile app.

## Stack

- React + TypeScript + Vite frontend
- Node.js + Express + TypeScript REST API
- PostgreSQL + Prisma ORM
- JWT sessions, bcrypt password hashing, Zod request validation

## Folder structure

```text
SmartCareHomeFYP/
├── backend/
│   ├── config/          # Environment settings and database client
│   ├── database/        # Prisma schema, migrations, and sample data
│   ├── middleware/      # Login, role, and access checks
│   ├── routes/          # Authentication, admin, doctor, and nursing APIs
│   ├── services/        # Shared backend operations such as audit logging
│   ├── app.ts           # Express app configuration
│   └── server.ts        # Starts the API server
├── frontend/
│   ├── public/          # Public static assets, including the app icon
│   └── src/
│       ├── components/  # Shared shells, form fields, and dialogs
│       ├── pages/       # Doctor and Nursing Manager dashboards
│       ├── services/    # API client
│       ├── styles/      # App stylesheets
│       ├── App.tsx      # Login and Admin application
│       └── main.tsx     # Frontend entry point
├── docker-compose.yml   # Local PostgreSQL service
└── package.json         # Workspace commands
```

## Start locally

Requirements: Node.js 20+, npm, and Docker Desktop (for the local PostgreSQL service).

1. Copy `backend/.env.example` to `backend/.env`. Replace the example database username and password in both `POSTGRES_USER` / `POSTGRES_PASSWORD` and `DATABASE_URL` with the same values. Generate a private JWT secret with `openssl rand -base64 32`.
2. Start the database with `docker compose --env-file backend/.env up -d db`.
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

Seeded local accounts (the seed assigns the same initial password to all):

- Admin: `admin@smartcarehome.local`
- Doctor: `arun.shrestha@smartcarehome.local`
- Nursing Manager: `sita.gurung@smartcarehome.local`
- Initial password: `ChangeMe123!`

Change these passwords before any shared or deployed use. All seed data is fictional. If the seed has already been run, run `npm run db:seed` to add the sample role assignments and dashboard tasks; existing account passwords are not reset.

After signing in, choose **Change password** under your name at the bottom of the sidebar. Enter the current password and a new password of at least 8 characters. Running the seed again adds missing demo records but does not reset existing account passwords.

## Current web increment

- Admin login and authenticated session restoration
- Overview metrics, resident attention list, activity, and quick links
- Resident create, edit, search, and archive
- Staff account create, edit, role assignment, and activate/deactivate
- Room create, edit, and delete (occupied rooms are protected)
- Audit trail for administrative changes
- Doctor dashboard: assigned residents, appointments, clinical reviews, and care-plan review queue
- Nursing Manager dashboard: shift overview, assigned care tasks, residents, team, and handover
- Role-protected API endpoints for doctors and nursing staff; dashboard task completion is saved and audited

Doctor accounts use the `DOCTOR` role; Nursing Manager accounts use the existing `NURSE` role. Admins can create additional staff accounts under **Team & roles**. Family and resident workflows remain in the planned mobile app scope.

## API

The API runs on port 4000. Login is `POST /api/auth/login`; protected endpoints are under `/api/admin`, `/api/doctor`, and `/api/nursing`. The frontend sends the JWT as a bearer token. `GET /api/health` reports API availability.

This is an academic prototype. Do not enter real resident/medical data or expose it to the public internet. Configure a strong `JWT_SECRET`, HTTPS, backups, and deployment-specific secrets before any shared deployment.
