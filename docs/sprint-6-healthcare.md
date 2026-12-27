# Sprint 6 healthcare workspace

The proposal's healthcare management branch covers medical records, vital signs,
medication, care plans, consultations and health history. The Doctor and
Nursing manager web workspaces now include a Healthcare page.

## Demonstration flow

1. Apply the database migration and start the API and website.
2. Open the doctor workspace and select **Healthcare**.
3. Choose an assigned resident. Add a consultation or history entry, record
   vital signs, create a care plan, or enter a medication order with explicit
   scheduled times.
4. Open the nursing workspace and select **Healthcare**. Choose an assigned
   resident to review records and plans, record vitals, add care-plan progress,
   or record the outcome of a scheduled medication entry.
5. Return to the doctor workspace and refresh to see the saved entries.
   The vital signs tab includes a reading-history chart.

These screens store data in PostgreSQL. Medication names, doses and schedules
are entered by the clinician. The application does not recommend treatment or
calculate doses. The input bounds are basic data-entry checks and require
clinical review before real-world use. The trend chart does not generate
clinical alerts, which the proposal schedules for Sprint 9.

## Local setup

From the repository root, with PostgreSQL running and the backend environment
already configured:

```sh
npm install
npm run db:generate
cd backend
npx prisma migrate deploy
cd ..
npm run dev
```

For a new, disposable demonstration database, `npm run db:seed` adds fictional
examples. Back up an existing database before applying migrations. The seed
provides an example doctor and nurse assignment for the demonstration.

## Verification

Backend and frontend TypeScript builds passed. All migrations were applied to
an isolated PostgreSQL 16 container and record, vital, medication outcome and
care-plan persistence were checked there. Live browser interactions and the
user's existing database were not tested.

The separate Expo presentation project remains a fictional demo. The live
Sprint 6 screens described here are in the web workspaces.
