# PULSE OS

A responsive React, TypeScript, and Vite UI preview for the PULSE personal operating system.

## Run locally

```sh
npm install
npm run dev
```

Vite serves the app at `http://localhost:5173` when that port is free. If it is occupied, Vite selects the next available port. Create a production build with `npm run build` and preview it with `npm run preview`.

## Install as a PWA

Deploy over HTTPS (or use localhost for development). The app includes a web manifest, 192px/512px icons, and an offline app-shell service worker. On supported browsers, use **Settings → Install PULSE OS**. On iPhone/iPad, use the browser Share menu and choose **Add to Home Screen**. The first page visit must finish loading while online before offline startup is available.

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
- A routine is a recurring task template (daily, weekly, or monthly). Weekly routines repeat on their start weekday; monthly routines repeat on their start day, clamped to month end. Each occurrence has its own completion record and respects its project's deadline.
- Areas are excluded from the MVP. Existing `pulse.areas` browser data is left untouched but hidden.
- The 360 original daily notes in `src/data/daily-quotes.json` rotate by the user's local date; daily reflections remain date-keyed journal entries in browser storage.

## Preview boundaries

This checkout contains the frontend only; it has no FastAPI service, authentication, or database configuration. Tasks, projects, goals, and reflections are stored in browser `localStorage` for this preview and are not synced to a server. Ask Pulse opens a full-window chat preview, but its AI service is unavailable and messages are not sent or saved. Do not use this local preview as durable or shared production storage.

The browser data keys used by the MVP are `pulse.tasks`, `pulse.projects`, `pulse.goals`, and `pulse.reflections`. Existing flat project and goal preview data under `pulse.collections` is read as a migration fallback; migrated goals start independent until assigned to a project. The `pulse.areas` key is not read or modified by the MVP.