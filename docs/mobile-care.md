# Mobile care work

This branch adds daily care observations to the database and API. Nurses can record an activity, notes and optional vital signs. Entries marked for sharing appear in the resident's Updates tab. The family view reads shared updates for linked residents.

The mobile project includes NurseCare and FamilyCare screen components. Their entry points are not connected to mobile sign-in yet. Family links also need an administration workflow. The nurse screen uses the existing nursing dashboard for tasks and residents.

## Local setup

After switching to this branch and installing dependencies, apply the new migration and regenerate the database client.

```sh
npm --workspace backend exec -- prisma migrate deploy
npm run db:generate
npm run dev:all
```

The shared flag is chosen when the nurse saves an entry. There is no separate approval queue in this increment. Use fictional data for the prototype.

The backend build and mobile TypeScript check passed. The screens have not been tested on a device.

## Sample care updates

After applying the migration, `npm run db:seed` adds two fictional shared updates for the Kamala Sharma demo resident. Existing entries are left unchanged.

## Nurse dashboard screen

The nurse screen includes an overview of open tasks and assistance requests, a task list, and a care entry form for daily activities and vital signs. It uses the existing nursing API through a request function supplied by the app. The screen still needs to be connected to the mobile app entry point.
