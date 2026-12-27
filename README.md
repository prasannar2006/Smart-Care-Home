# Smart Care Home

Role-based care-home management system. The website provides Admin, Doctor and Nursing Manager dashboards. The React Native app provides the Resident experience.

## Stack

- React + TypeScript + Vite frontend
- React Native + Expo mobile app
- Node.js + Express + TypeScript REST API
- PostgreSQL + Prisma ORM
- JWT sessions, bcrypt password hashing, Zod request validation

## Folder structure

```text
SmartCareHomeFYP/
├── backend/
│   ├── config/          # Environment settings and database client
│   ├── database/        # Prisma schema, migrations, and sample data
│   ├── middleware/      # Login and admin access checks
│   ├── routes/          # Authentication and admin API endpoints
│   ├── services/        # Shared backend operations such as audit logging
│   ├── app.ts           # Express app configuration
│   └── server.ts        # Starts the API server
├── frontend/
│   ├── public/          # Public static assets, including the app icon
│   └── src/
│       ├── components/  # Reusable form fields and dialogs
│       ├── services/    # API client
│       ├── styles/      # App stylesheets
│       ├── App.tsx      # Admin application and screens
│       └── main.tsx     # Frontend entry point
├── mobile/              # Expo React Native app for residents
├── docker-compose.yml   # Local PostgreSQL service
└── package.json         # Workspace commands
```

## Start locally

Requirements: Node.js LTS, npm, and Docker Desktop (for the local PostgreSQL service). The Expo SDK used by the mobile app requires Node.js 22.13 or newer.

1. Copy `backend/.env.example` to `backend/.env`. Replace the example database username and password in both `POSTGRES_USER` / `POSTGRES_PASSWORD` and `DATABASE_URL` with the same values. Generate a private JWT secret with `openssl rand -base64 32`.
2. Start the database with `docker compose --env-file backend/.env up -d db`.
3. Install packages from the repository root: `npm install`.
4. Create the database tables and sample records:

   ```sh
   npm run db:generate
   npm run db:migrate
   npm run db:seed
   ```

5. Start everything together with `npm run dev:all`. This starts the API, website and Expo Metro. Open <http://localhost:5173> for the website and <http://localhost:8081> for the mobile web preview. Expo also displays a QR code for a phone.
6. Alternatively, run `npm run dev` for the API and website, then `npm run dev:mobile` in a second terminal for interactive Expo controls. Stop any earlier copies first to avoid port conflicts.

To inspect the PostgreSQL tables and records in a browser, run `npm run db:studio` in another terminal and open <http://localhost:5555>.

## Resident mobile app

The mobile app provides a resident sign-in, room card, upcoming appointments and one-tap assistance requests. It stores the login token in the device's secure storage. Resident API requests are scoped to the signed-in resident account.

Start the backend first with `npm run dev:backend`. In another terminal, start Expo from the repository root:

```sh
npm run dev:mobile
```

Press `a` to open an Android emulator or `i` to open an iOS simulator. For a physical phone, keep the phone and computer on the same Wi-Fi network and scan the QR code in Expo Go. The start script detects the computer's local address each time. Set `EXPO_PUBLIC_API_URL` in `mobile/.env` only when you need to override the address.

You can also preview in a browser with `npm run dev:mobile:web` or press `w` in the Expo terminal. The browser preview stores its session token in browser storage; iOS and Android store it in device secure storage.

On a physical iPhone, sign in to the same free Expo account in Expo Go and in the Expo CLI. In a terminal, run `cd mobile && npx expo login`; in Expo Go, sign in from the account screen and reload the project. This sign-in requirement applies to physical iOS devices using Expo Go; Android devices and simulators are not affected.

The seed data includes a resident demo account: `kamala.sharma@resident.smartcarehome.local` with initial password `ChangeMe123!`. Running `npm run db:migrate`, `npm run db:generate`, and `npm run db:seed` prepares the resident profile and a sample appointment. Existing passwords are not reset by reseeding.

Resident accounts can see their own room and appointments, request help with an optional note, see an open request, and cancel a request before the care team acknowledges it. Nurses can list and update help requests through `/api/nursing/assistance-requests`. The app does not yet include family access or medical records.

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

The website uses the role selected on the sign-in page. The seeded doctor is `arun.shrestha@smartcarehome.local` and the nursing manager is `sita.gurung@smartcarehome.local`. Both use the initial password `ChangeMe123!`. Running `npm run db:seed` adds missing demo assignments and tasks without resetting existing passwords.

The project proposal describes later healthcare and family communication increments; this first mobile slice implements the Resident dashboard and assistance request.

## API

The API runs on port 4000. Login is `POST /api/auth/login`; protected admin endpoints are under `/api/admin`, and resident mobile endpoints are under `/api/resident`. The clients send JWTs as bearer tokens. `GET /api/health` reports API availability.

This is an academic prototype. Do not enter real resident/medical data or expose it to the public internet. Configure a strong `JWT_SECRET`, HTTPS, backups, and deployment-specific secrets before any shared deployment.

## Account onboarding and password recovery

The website and resident mobile app support first-login password changes and email reset codes. Newly created residents require an email address. Adding a resident or team member generates a unique temporary password and sends the login details. Use **Send login** in the admin tables to issue a new temporary password if delivery fails. This invalidates existing sessions for that account.

Existing accounts keep their current passwords and are not forced to change them by the migration. Newly seeded accounts require a change on first login. Reseeding does not reset existing passwords.

### Email setup

For local development, the default is a private file outbox in `backend/.mail-outbox/`. Open the JSON files locally to read the captured messages. They contain temporary passwords or reset codes. The folder is ignored by Git. Remove captured messages when no longer needed.

To deliver real emails, edit your private `backend/.env` and set these values using your mail provider’s SMTP settings.

```dotenv
MAIL_MODE="smtp"
SMTP_HOST="your_smtp_host"
SMTP_PORT=587
SMTP_USER="your_smtp_username"
SMTP_PASSWORD="your_smtp_password"
MAIL_FROM="Smart Care Home <your_verified_sender@example.com>"
```

Restart the backend after changing these settings. Port 465 uses implicit TLS and other ports require STARTTLS. Use a verified sender and a provider authorized to send to your recipients. No real emails are sent in outbox mode.

On an existing database, apply the new migration and regenerate the Prisma client before restarting.

```sh
npm --workspace backend exec -- prisma migrate deploy
npm run db:generate
npm run dev:all
```

Reset codes expire after 30 minutes and can be used once. A password change or reset invalidates previous sessions. The prototype’s rate limits are per API process. Before deployment, use a shared rate-limit store, HTTPS and a production mail delivery service. Avoid real resident data in the local prototype.

See [next week’s work](docs/next-week-work.md) for the submission points.


## Current care workspace work

See [AUDIT.md](AUDIT.md) for verified scope and remaining work. The web doctor
and nursing workspaces include healthcare records, incidents, appointments and
descriptive trend reviews. The mobile nurse healthcare panel is implemented
as a component but is not connected to the app's entry point. The separate
`mobile-nurse` project remains a presentation demo.

With the project environment configured and PostgreSQL running, apply the
new migrations after backing up any existing database.

```sh
npm ci
npm --prefix mobile ci
npm --prefix mobile-nurse ci
npm run db:generate
cd backend
npx prisma migrate deploy
cd ..
npm --workspace backend run test:care
npm run dev
```

In the web workspace, open Healthcare to review resident records. Doctors can
schedule appointments from Appointments. Shared care updates and new
appointments create in-app notifications for the resident and linked family
contacts. The resident mobile app includes an Alerts tab. Push delivery and
the family and nurse mobile entry points remain unverified or incomplete.
