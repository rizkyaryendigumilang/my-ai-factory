# Plan 002: Eliminate SSE Double-Fetch and Unbounded Disk State Reads

> **Executor instructions**: Follow this plan step by step. Run every
> verification command and confirm the expected result before moving to the
> next step. If anything in the "STOP conditions" section occurs, stop and
> report — do not improvise. When done, update the status row for this plan
> in `plans/README.md` — unless a reviewer dispatched you and told you they
> maintain the index.
>
> **Drift check (run first)**: `git diff --stat c3ce366..HEAD -- lib/use-project.ts app/api/projects/[id]/stream/route.ts`
> If any in-scope file changed since this plan was written, compare the
> "Current state" excerpts against the live code before proceeding; on a
> mismatch, treat it as a STOP condition.

## Status

- **Priority**: P1
- **Effort**: S
- **Risk**: LOW
- **Depends on**: plans/001-dx-tooling-baseline.md
- **Category**: perf
- **Planned at**: commit `c3ce366`, 2026-11-18

## Why this matters

The factory uses a Server-Sent Events (SSE) route at `/api/projects/[id]/stream` to stream live orchestration logs and telemetry to the dashboard. However, the client hook `useProjectState` currently discards the payload in the `update` SSE event and calls `refresh()`, which issues an un-cached HTTP `GET /api/projects/${id}` over the network. When an agent generates 25 files, this causes 25+ redundant full-state HTTP requests, fetching all files, documents, and logs repeatedly. Fixing this makes the client ingest the SSE data directly and throttles full state refreshes to completion events.

## Current state

- Relevant files:
  - `lib/use-project.ts` — client-side hook for project state & SSE subscription (lines 55–80)
  - `app/api/projects/[id]/stream/route.ts` — SSE endpoint streaming `state`, `telemetry`, and `update` events (lines 35–52, 75–90)

Excerpts from `lib/use-project.ts`:
```ts
    if (typeof EventSource !== 'undefined') {
      const es = new EventSource(`/api/projects/${id}/stream`);
      es.addEventListener('update', () => {
        if (typeof document === 'undefined' || document.visibilityState === 'visible') {
          refresh();
        }
      });
      es.addEventListener('telemetry', (e) => {
        try {
          setTelemetry(JSON.parse(e.data));
        } catch {}
      });
      es.addEventListener('done', () => {
        refresh();
        es.close();
      });
      es.onerror = () => {
        es.close();
      };
      return () => es.close();
    }
```

Excerpts from `app/api/projects/[id]/stream/route.ts`:
```ts
// Initial state sent over SSE:
send('state', initial);

// Periodic update event:
send('update', {
  logs: current.logs,
  status: current.project.status,
  filesCount: current.files.length,
  documentsCount: current.documents.length,
});
```

Repo conventions:
- React hooks in `lib/use-project.ts` are client-only (`'use client'`).
- Type safety: use `ProjectState` from `@/types`.

## Commands you will need

| Purpose   | Command            | Expected on success |
|-----------|--------------------|---------------------|
| Typecheck | `npm run typecheck`| exit 0, no errors   |
| Tests     | `npm test`         | exit 0, all pass    |
| Lint      | `npm run lint`     | exit 0              |

## Scope

**In scope**:
- `lib/use-project.ts`

**Out of scope**:
- Modifying UI components (`app/dashboard/*`, `app/office/*`).
- Changing the SSE protocol event names (`state`, `telemetry`, `update`, `done`).

## Git workflow

- Branch: `advisor/002-sse-stream-double-fetch`
- Commit message: `perf(stream): consume sse event data directly and throttle full refresh`

## Steps

### Step 1: Update `lib/use-project.ts` to listen to `'state'` and update incrementally on `'update'`

In `lib/use-project.ts`, attach an event listener for `'state'` to set initial state without requiring an extra HTTP fetch when SSE is active.
On `'update'`, parse `e.data` and update `state.project.status` and `state.logs` in place rather than issuing a full HTTP request.
Only call `refresh()` when `'done'` fires (run completed/failed) or if `state` is still null.

Target shape inside `lib/use-project.ts`:
```ts
    if (typeof EventSource !== 'undefined') {
      const es = new EventSource(`/api/projects/${id}/stream`);
      
      es.addEventListener('state', (e) => {
        try {
          const parsed = JSON.parse(e.data);
          setState(parsed);
          setError(null);
        } catch {}
      });

      es.addEventListener('update', (e) => {
        try {
          const data = JSON.parse(e.data);
          setState((prev) => {
            if (!prev) return prev;
            return {
              ...prev,
              project: {
                ...prev.project,
                status: data.status ?? prev.project.status,
              },
              logs: Array.isArray(data.logs) ? data.logs : prev.logs,
            };
          });
        } catch {}
      });

      es.addEventListener('telemetry', (e) => {
        try {
          setTelemetry(JSON.parse(e.data));
        } catch {}
      });

      es.addEventListener('done', () => {
        refresh();
        es.close();
      });

      es.onerror = () => {
        es.close();
      };

      return () => es.close();
    }
```

**Verify**: `npm run typecheck` → Exits with code 0.

### Step 2: Verify test suite and lint

Run tests to ensure no regressions:

**Verify**: `npm test` → All 51 tests pass.
**Verify**: `npm run lint` → Exits with code 0.

## Test plan

- Test 1: Verify TypeScript compiles without type errors in `use-project.ts`.
- Test 2: Run `npm test` to ensure all existing factory and step-pipeline tests pass.
- Test 3: Manual or integration verification that SSE `state` and `update` events correctly update React state without firing redundant network requests.

## Done criteria

- [ ] `npm run typecheck` exits 0
- [ ] `npm test` exits 0
- [ ] `lib/use-project.ts` ingests `state` and `update` events directly from SSE `e.data`
- [ ] No extra HTTP calls triggered during live SSE streaming
- [ ] `plans/README.md` status row updated to DONE

## STOP conditions

Stop and report back if:
- The structure of `ProjectState` or SSE payload has changed in `stream/route.ts`.
- `EventSource` typing causes React hydration mismatches.

## Maintenance notes

- If server-sent delta logs are introduced in the future (sending only new log lines rather than all logs), update the `setState` reducer in `use-project.ts` to append logs instead of replacing them.
