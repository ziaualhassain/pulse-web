# PULSE OS

A responsive React, TypeScript, and Vite UI preview for the PULSE personal operating system.

## Run locally

```sh
npm install
npm run dev
```

Vite serves the app at `http://localhost:5173` when that port is free. If it is occupied, Vite selects the next available port. Create a production build with `npm run build` and preview it with `npm run preview`.

## Planning hierarchy

```text
Project (optional)
└── Goal (optional project parent)
    └── Task (optional project and goal parent)
        └── Routine (a task marked as repeatable)
```

- Projects can exist without goals.
- Goals can belong to a project or remain independent.
- Tasks can belong directly to a project, to a goal, to both, or remain independent.
- Choosing a goal while creating a task automatically assigns the task to that goal's project, when it has one.
- A routine is still a task, so it can use the same project and goal relationships.
- Areas remain user-defined and independent from the project hierarchy.

## Preview boundaries

This checkout contains the frontend only; it has no FastAPI service, authentication, or database configuration. Tasks, projects, goals, areas, and reflections are stored in browser `localStorage` for this preview and are not synced to a server. The Ask Pulse composer explains that AI planning is unavailable; submitting an intention does not send or save it. Do not use this local preview as durable or shared production storage.

The browser data keys are `pulse.tasks`, `pulse.projects`, `pulse.goals`, `pulse.areas`, and `pulse.reflections`. Existing flat project and goal preview data under `pulse.collections` is read as a migration fallback; migrated goals start independent until assigned to a project.