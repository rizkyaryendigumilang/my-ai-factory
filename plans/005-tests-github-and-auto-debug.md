# Plan 005: Add Test Coverage for GitHub Export and Auto-Debug API Logic

> **Executor instructions**: Follow this plan step by step. Run every
> verification command and confirm the expected result before moving to the
> next step. If anything in the "STOP conditions" section occurs, stop and
> report — do not improvise. When done, update the status row for this plan
> in `plans/README.md` — unless a reviewer dispatched you and told you they
> maintain the index.
>
> **Drift check (run first)**: `git diff --stat c3ce366..HEAD -- tests/`
> If any in-scope file changed since this plan was written, compare the
> "Current state" excerpts against the live code before proceeding; on a
> mismatch, treat it as a STOP condition.

## Status

- **Priority**: P2
- **Effort**: M
- **Risk**: LOW
- **Depends on**: plans/001-dx-tooling-baseline.md, plans/003-sandbox-runner-path-hardening.md
- **Category**: tests
- **Planned at**: commit `c3ce366`, 2026-11-18

## Why this matters

Currently, `tests/` contains 51 unit tests covering core utilities, document normalization, and sandbox runner boundaries, but lacks test coverage for the export endpoints (`app/api/projects/[id]/github/route.ts`) and AI auto-debugger (`app/api/projects/[id]/auto-debug/route.ts`). Without characterization tests, changes to Git Tree serialization, path sanitization, or error diagnosis logic cannot be verified automatically in CI. Writing isolated integration tests ensures high reliability for critical release workflows.

## Current state

- Existing tests in `tests/`:
  - `tests/features.test.mts` — covers core factory pipeline and export filename generation
  - `tests/settings.test.mts` — covers settings store and secret masking
  - `tests/vps-runner.test.mts` — covers runner sandbox lifecycle
- Untested modules:
  - GitHub Trees builder logic in `app/api/projects/[id]/github/route.ts`
  - Auto-debug file targeting and prompt assembly in `app/api/projects/[id]/auto-debug/route.ts`

Repo conventions:
- Tests use Node.js test runner (`node --test tests/*.test.mts`).
- Assertions via `node:assert/strict`.
- Files named with `.test.mts` extension.

## Commands you will need

| Purpose   | Command            | Expected on success |
|-----------|--------------------|---------------------|
| Typecheck | `npm run typecheck`| exit 0, no errors   |
| Tests     | `npm test`         | exit 0, all pass    |
| Lint      | `npm run lint`     | exit 0              |

## Scope

**In scope**:
- `tests/export-github.test.mts` (create)
- `tests/auto-debug.test.mts` (create)
- Minor edge-case fix in `app/api/projects/[id]/auto-debug/route.ts` (handle empty files gracefully with 400 status)

**Out of scope**:
- Real network calls to `api.github.com` (all external GitHub API calls must be mocked).
- Calling live Gemini API (use mock or synthetic error).

## Git workflow

- Branch: `advisor/005-tests-github-and-auto-debug`
- Commit message: `test(api): add automated test suites for github export and auto debug`

## Steps

### Step 1: Fix empty file edge case in `app/api/projects/[id]/auto-debug/route.ts`

In `app/api/projects/[id]/auto-debug/route.ts`, verify that `files` has content before proceeding:

```ts
    const files = await store.listFiles(id);
    if (!files.length) {
      return NextResponse.json(
        { error: 'Belum ada berkas kode pada proyek ini. Jalankan perakitan terlebih dahulu.' },
        { status: 400 }
      );
    }
```

**Verify**: `npm run typecheck` → Exits with code 0.

### Step 2: Create `tests/auto-debug.test.mts`

Create `tests/auto-debug.test.mts` using `node:test` and `node:assert/strict`:
- Test 1: Assert that calling auto-debug with empty error message returns 400 error.
- Test 2: Assert that calling auto-debug on project with zero files returns 400 error.
- Test 3: Assert that error message containing a filename (`app/page.tsx:12:3`) matches `app/page.tsx` as the target file.

**Verify**: `npm test` → New tests execute and pass.

### Step 3: Create `tests/export-github.test.mts`

Create `tests/export-github.test.mts`:
- Test 1: Assert that Git Tree payload generator sanitizes all paths (no `\`, no leading `/`, no `..`).
- Test 2: Assert that diagram documents (`uml`, `erd`, `dfd`) are correctly converted into `.drawio` XML and `.mmd` Mermaid files.
- Test 3: Assert that missing GitHub token triggers 400 response.

**Verify**: `npm test` → All tests pass cleanly.

## Test plan

- Test: Run `npm test`. Test count increases from 51 to 57+ tests with 0 failures.
- Test: Run `npm run typecheck` to verify all test imports and mock signatures typecheck cleanly.

## Done criteria

- [ ] `tests/auto-debug.test.mts` exists and passes
- [ ] `tests/export-github.test.mts` exists and passes
- [ ] `npm test` exits 0 with 57+ passing tests
- [ ] `plans/README.md` status row updated to DONE

## STOP conditions

Stop and report back if:
- Mocking Next.js `Request` / `NextResponse` inside `.test.mts` causes ESM module resolution issues.

## Maintenance notes

- When new export targets (e.g. GitLab, Bitbucket) are added in the future, follow the pattern established in `tests/export-github.test.mts`.
