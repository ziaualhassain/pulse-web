# PULSE OS

A responsive React, TypeScript, and Vite UI preview for the PULSE personal operating system.

## Run locally

```sh
npm install
npm run dev
```

Vite serves the app at `http://localhost:5173` when that port is free. If it is occupied, Vite selects the next available port. Create a production build with `npm run build` and preview it with `npm run preview`. Vite alone does not run the chat API.

To test Ask Pulse locally, set `OPENAI_API_KEY` in the Vercel project's Development environment, link the project with `npx vercel link`, pull the environment with `npx vercel env pull .env.local --environment=development`, and run `npx vercel dev`. Keep the key and `.env.local` private; do not put a key in client code. Chat requests use the OpenAI API and may incur charges.

## Install as a PWA

Deploy over HTTPS (or use localhost for development). The app includes a web manifest, 192px/512px icons, and an offline app-shell service worker. On supported browsers, use **Settings → Install PULSE OS**. On iPhone/iPad, use the browser Share menu and choose **Add to Home Screen**. The first page visit must finish loading while online before offline startup is available.

## Build an Android APK

The Capacitor Android project lives in this repo. Use Node.js 20+, JDK 21, and Android SDK Platform 35 with Build Tools 35.0.0. Install the SDK with Android Studio or `sdkmanager`, accept the SDK licenses, and set `ANDROID_HOME` to its location (typically `~/Library/Android/sdk` on macOS).

```sh
npm ci
npm run android:apk
```

The debug APK is written to [`android/app/build/outputs/apk/debug/app-debug.apk`](./android/app/build/outputs/apk/debug/app-debug.apk). Transfer it to an Android phone and open it to install, or run `adb install -r android/app/build/outputs/apk/debug/app-debug.apk` with USB debugging enabled. The debug build is for testing, not Play Store distribution.

The Android preview bundles the planner and timer. It uses separate on-device storage, does not support push notifications, and does not connect to the web-only Ask Pulse API. The Vercel web build still uses `npm run build`.

## Planning hierarchy

```text
Project (optional)
└── Goal (optional project parent)
    └── Task (optional project and goal parent)
        └── Routine (a task marked as repeatable)
```

- Projects can exist without goals.
- Goals can belong to a project or remain independent.
- Goals can be created from the task form and linked to the currently selected project.
- Tasks can belong directly to a project, to a goal, to both, or remain independent.
- Choosing a goal while creating a task automatically assigns the task to that goal's project, when it has one.
- Projects can have an optional deadline. A task assigned to a project cannot have a due date later than that deadline.
- Project summaries show completed tasks and elapsed project time against the deadline, when one is set.
- A routine is a recurring task template with a start date and optional inclusive end date. Choose daily, weekly, monthly, or specific weekdays. Weekly routines repeat on their start weekday; monthly routines repeat on their start day, clamped to month end. With no end date, a routine continues indefinitely unless limited by a linked project's deadline. Each occurrence has its own completion record.
- Areas are excluded from the MVP. Existing `pulse.areas` browser data is left untouched but hidden.
- The 360 original daily notes in `src/data/daily-quotes.json` rotate by the user's local date; daily reflections remain date-keyed journal entries in browser storage.

## Deep work timer

Use the floating clock on any main page to start a focus countdown with a preset or a custom duration from 1 to 480 minutes. A session can optionally be linked to a task or routine; finishing it does not mark the task complete. Pause, resume, or stop the timer from the same panel. The running deadline or paused time is saved on this browser, so the session and its completion state can be restored after reopening. This is an in-app timer: it does not send push notifications or sound an alert while Pulse is closed.

## Preview boundaries

Tasks, projects, goals, reflections, profile details, and chat history are stored in browser `localStorage` and are not synced across devices. Clearing browser data removes them. Ask Pulse saves conversations automatically; use the chat history menu to reopen, start, or delete a chat. Ask Pulse sends recent conversation messages to the server-side Vercel function and OpenAI. Sharing a limited snapshot of project names/deadlines, goal names/relationships, and task titles, dates, status and relationships is optional and must be enabled within the chat; profile details and reflections are not included. Switching chats or reopening Ask Pulse turns sharing off. Generated plans are proposals: users must review and confirm the project, goals and scheduled tasks before creation. Tasks appear in Pulse's calendar, not an external calendar.

The browser data keys used by the MVP are `pulse.tasks`, `pulse.projects`, `pulse.goals`, `pulse.reflections`, `pulse.profile`, `pulse.chats`, and `pulse.deepWorkTimer`. Existing flat project and goal preview data under `pulse.collections` is read as a migration fallback; migrated goals start independent until assigned to a project. The `pulse.areas` key is not read or modified by the MVP.

The app has no user authentication or shared database. The API's in-memory request limit is per serverless instance and is not a robust abuse or cost control; add authentication and shared rate limiting before broad deployment. Browser storage is not a durable backup.