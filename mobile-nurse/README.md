# Smart Care Home nursing dashboard preview

This is a separate Expo project. It uses the website's forest green, cream and soft green palette. It contains an overview, assigned tasks, assistance requests, resident selection, daily care entries and vital sign fields.

The preview starts on a nurse sign-in screen. Select a fictional day, evening or night nurse, then select Enter demo workspace to view their assigned duties. The example email and password are illustrative. The dashboard uses fictional in-memory data. The displayed fields are illustrative and do not collect credentials. Changes last until the app reloads. It has no account sign-in, email delivery or connection to the project database.

## Run

From the repository root:

```sh
cd mobile-nurse
npm install
npm start
```

Scan the QR code in Expo Go or press `w` for the browser preview. Use the same Wi-Fi network for the phone and computer. Press `Ctrl+C` to stop Expo.

## Files

- `App.tsx` starts the preview.
- `src/demoShifts.ts` contains the fictional shift schedule.
- `src/NurseSignInPreview.tsx` contains the visual sign-in screen.
- `src/NurseDashboard.tsx` contains the dashboard screens.
- `src/theme.ts` holds the shared colors and typography.
- `src/CareEntryCard.tsx` displays recorded observations.
- `src/demoCareStore.ts` supplies the fictional preview data.
