# Smart Care Home implementation audit

## Scope and evidence

This is a functional inventory of the repository. **Complete** requires a
verified UI → API → database → UI workflow with the required permissions.
No row below is marked Complete because the full browser/device and permission
flows have not been verified. Authentication and security-focused code review
and tests were not performed. A qualified independent review is needed.

**Partial** means relevant implementation exists or was added, with gaps or
unverified behavior. **Missing** means no implementation was identified in the
functional inventory. **Broken** is reserved for a reproduced failure.

| ID | Requirement | Status | Evidence | Work needed |
|---|---|---|---|---|
| SET01 | Install and builds | Partial | Isolated `npm ci --offline` at root, `mobile`, `mobile-nurse`; backend and frontend builds, both mobile typechecks and Expo web exports passed | Native-device and browser walkthrough |
| SET02 | Database migrations | Partial | All 10 migrations deployed to disposable PostgreSQL 16 | Back up and migrate the intended environment |
| US01 | Role-based login | Partial | Existing `backend/routes/auth.routes.ts`, `frontend/src/App.tsx`, `mobile/App.tsx` | Independent security review and end-to-end verification |
| US02 | Account management | Partial | `backend/routes/admin.routes.ts`, `frontend/src/App.tsx` | Verify real account lifecycle |
| US03 | Roles and permissions | Partial | Existing role definitions in `backend/database/schema.prisma` | Independent permission review |
| US04 | Residents and rooms | Partial | Admin routes and web workspace | Verify full room and capacity workflows |
| US05 | Doctor assigned records | Partial | `backend/routes/healthcare.routes.ts`, `HealthcareWorkspace.tsx` | Verify with assigned and unassigned test users |
| US06 | Consultations, diagnoses, prescriptions, plans | Partial | Healthcare records, orders and plans in healthcare route and workspace | Browser workflow and clinical terminology review |
| US07 | Nurse vitals, medication, observations | Partial | Healthcare routes, `mobile/NurseCare.tsx`, `mobile/NurseHealthcarePanel.tsx` | Live mobile entry point and device verification |
| US08 | Incidents | Partial | Incident model, healthcare route, web and mobile panels | Verify reporting and review in live UI |
| US09 | Family approved updates | Partial | `backend/routes/care-observations.routes.ts`, `mobile/FamilyCare.tsx` | Family mobile entry point and independent privacy review |
| US10 | Family notifications | Partial | Notification model, `care-notifications.ts`, `mobile/CareNotifications.tsx`; isolated persistence passed | Verify live family UI and push delivery |
| US11 | Resident appointments and care | Partial | `backend/routes/resident.routes.ts`, `mobile/App.tsx`, `CareUpdates.tsx` | Device and API walkthrough |
| US12 | Assistance requests | Partial | Resident and nursing routes, `mobile/App.tsx`, `mobile/NurseCare.tsx` | Verify accept, response and closure end to end; response notes not implemented |
| US13 | Trend review flags | Partial | `trend-rules.ts`, healthcare route and web trend tab; four rule tests passed | Staff review and clinical validation; mobile integration |
| US14 | Audit trail | Partial | `backend/services/audit.ts`, healthcare write routes | Verify all required event types and audit UI |
| US15 | Admin summary reports | Partial | Admin dashboard route and web workspace | Verify live report totals |
| INV01 | Temporary invitations, expiry, resend | Partial | Existing account and admin routes | Independent review and real email verification |
| INV02 | Password recovery codes and session handling | Partial | Existing account routes and UI components | Independent review; requested security tests not run |
| INV03 | SMTP delivery | Partial | Existing account email service and environment example | Real delivery not verified |
| ADM01 | Activate and disable accounts | Partial | Existing admin routes | Verify lifecycle in UI |
| ADM02 | Family links and staff assignments | Partial | Resident assignments in schema and seed | Complete and verify management interfaces |
| ADM03 | Room capacity | Partial | Room and resident models and admin routes | Verify capacity behavior |
| DOC01 | Doctor records and history | Partial | Healthcare workspace and records API | Live UI verification |
| DOC02 | Appointments | Partial | `DoctorAppointments.tsx`, healthcare appointment routes | Verify resident and family display |
| DOC03 | Care updates and alerts | Partial | Shared observations, trend rules and review tab | Live review workflow |
| NUR01 | Mobile tasks and daily care | Partial | `mobile/NurseCare.tsx` | Panel exists; mobile app entry point is not connected |
| NUR02 | Medication outcomes | Partial | Healthcare routes and nurse healthcare panel | Live mobile workflow |
| MGR01 | Separate nursing-manager workspace | Partial | `NursingManagerDashboard.tsx` currently shares the nurse role | Separate manager role and permissions require independent design and review |
| MGR02 | Assign nurses and shifts | Partial | `NurseAssignments.tsx` and nursing assignment routes provide duty scheduling | Separate manager identity and live workflow remain incomplete |
| MGR03 | Compliance, overdue tasks, incidents, assistance, reports | Partial | Nursing dashboard has tasks and handover views; incident and trend records exist | Add manager oversight reports and live verification |
| RES01 | Resident profile, appointments, care and help | Partial | `mobile/App.tsx`, resident routes | Device walkthrough |
| FAM01 | Family appointments and notifications | Partial | `mobile/FamilyCare.tsx`, notifications component | Family entry point and appointments UI remain incomplete |
| NOT01 | In-app read/unread | Partial | Notification routes and mobile component; persistence checked in PostgreSQL | Verify UI → API → UI |
| NOT02 | Push notifications | Missing | No push delivery integration identified | Delivery integration and device verification |
| VAL01 | Input validation | Partial | Zod schemas in routes, `vital-entry.ts`; four validation tests passed | Verify remaining forms and inputs |
| UX01 | Loading, empty and error states | Partial | Healthcare workspace and mobile care panels | Review all screens interactively |
| TEST01 | Automated tests and coverage | Partial | `npm --workspace backend run test:care` passed 8 tests; coverage for the two tested care services was 100% lines | Repository-wide core coverage and requested test framework suite not established |
| TEST02 | Jest, Supertest and Cypress | Missing | Existing care tests use Node's test runner | Add the requested suites if required |
| TEST03 | Full requested end-to-end scenario | Partial | Disposable database migrations and selected persistence checks passed | Full UI, email, push, role and device flow not run |
| SEED01 | Fictional demo data | Partial | `backend/database/seed.ts` | Verify seed and every role's demonstration flow on a disposable database |

## Verification details

The repository uses Express, Prisma, PostgreSQL, React, Expo and Node's test
runner. No Firebase or Cloudinary integration was verified. Installation and
build checks were performed in an isolated copy. The original database was not
modified. PostgreSQL tests covered care persistence and in-app notification
creation and read state. Expo lint attempted to install missing ESLint
configuration and was stopped in the isolated copy.

Trend flags describe three strictly rising or falling readings. They have no
validated clinical significance and are not a substitute for clinical review.
No clinical alert delivery or real-device push was verified.
