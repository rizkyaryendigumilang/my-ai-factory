# Plan 003: Harden VPS Sandbox Runner and Path Traversal Boundaries

> **Executor instructions**: Follow this plan step by step. Run every
> verification command and confirm the expected result before moving to the
> next step. If anything in the "STOP conditions" section occurs, stop and
> report — do not improvise. When done, update the status row for this plan
> in `plans/README.md` — unless a reviewer dispatched you and told you they
> maintain the index.
>
> **Drift check (run first)**: `git diff --stat c3ce366..HEAD -- lib/vps-runner.ts app/api/projects/[id]/github/route.ts`
> If any in-scope file changed since this plan was written, compare the
> "Current state" excerpts against the live code before proceeding; on a
> mismatch, treat it as a STOP condition.

## Status

- **Priority**: P1
- **Effort**: S
- **Risk**: LOW
- **Depends on**: plans/001-dx-tooling-baseline.md
- **Category**: security
- **Planned at**: commit `c3ce366`, 2026-11-18

## Why this matters

The factory spins up Next.js preview sandboxes on VPS disk paths based on `projectId`. Currently, `getProjectSandboxDir(projectId)` resolves directory paths directly with `path.join(getBaseSandboxDir(), projectId)` without validating whether `projectId` contains path traversal sequences (`..`). Additionally, the GitHub export route at `app/api/projects/[id]/github/route.ts` constructs Git Trees without passing `f.file_path` through `sanitizePath`, allowing paths with Windows backslashes or traversal segments to be pushed to GitHub API, which causes HTTP 422 errors. This plan hardens directory resolution and path sanitization.

## Current state

- Relevant files:
  - `lib/vps-runner.ts` — VPS sandbox process manager; lines 96–100 and line 250:
```ts
export function getProjectSandboxDir(projectId: string): string {
  const dir = path.join(getBaseSandboxDir(), projectId);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}
```
  - `app/api/projects/[id]/github/route.ts` — GitHub export endpoint; lines 71–75:
```ts
    // Prepare all files
    const fileItems: { path: string; content: string }[] = [];
    for (const f of state.files) {
      fileItems.push({ path: f.file_path, content: f.file_content });
    }
```
  - `lib/ecc-core.ts` — contains canonical `sanitizePath(p: string)` helper (lines 47–53).

Repo conventions:
- Use `sanitizePath` from `@/lib/ecc-core` or safe regex `/^[a-zA-Z0-9_-]{1,64}$/`.
- Throw or skip invalid entries deterministically.

## Commands you will need

| Purpose   | Command            | Expected on success |
|-----------|--------------------|---------------------|
| Typecheck | `npm run typecheck`| exit 0, no errors   |
| Tests     | `npm test`         | exit 0, all pass    |
| Lint      | `npm run lint`     | exit 0              |

## Scope

**In scope**:
- `lib/vps-runner.ts`
- `app/api/projects/[id]/github/route.ts`
- `tests/vps-runner.test.mts` (add test case for safe path boundary)

**Out of scope**:
- Changing the Caddy reverse proxy configuration.
- Modifying the underlying database schema.

## Git workflow

- Branch: `advisor/003-sandbox-runner-path-hardening`
- Commit message: `fix(security): harden sandbox runner directory bounds and github file paths`

## Steps

### Step 1: Sanitize and enforce boundary in `lib/vps-runner.ts`

In `lib/vps-runner.ts`:
1. Add a safe ID validator:
```ts
function sanitizeProjectId(id: string): string {
  const clean = String(id ?? '').replace(/[^a-zA-Z0-9_-]/g, '').trim();
  if (!clean || clean.length > 64) {
    throw new Error('Project ID tidak valid atau mengandung karakter terlarang');
  }
  return clean;
}
```
2. Update `getProjectSandboxDir(projectId: string)`:
```ts
export function getProjectSandboxDir(projectId: string): string {
  const safeId = sanitizeProjectId(projectId);
  const base = path.resolve(getBaseSandboxDir());
  const dir = path.resolve(base, safeId);
  if (!dir.startsWith(base + path.sep)) {
    throw new Error('Direktori sandbox di luar batas aman');
  }
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}
```
3. Update `removeProjectSandbox(projectId: string)` to use `sanitizeProjectId`:
```ts
export async function removeProjectSandbox(projectId: string): Promise<boolean> {
  await stopSandboxRunner(projectId);
  runners.delete(projectId);
  const safeId = sanitizeProjectId(projectId);
  const dir = path.join(getBaseSandboxDir(), safeId);
...
```

**Verify**: `npm test` → Passes existing vps-runner tests.

### Step 2: Sanitize file paths in `app/api/projects/[id]/github/route.ts`

In `app/api/projects/[id]/github/route.ts`, import `sanitizePath` from `@/lib/ecc-core`:
```ts
import { sanitizePath } from '@/lib/ecc-core';
```
And sanitize `f.file_path` before adding to `fileItems`:
```ts
    // Prepare all files
    const fileItems: { path: string; content: string }[] = [];
    for (const f of state.files) {
      const cleanPath = sanitizePath(f.file_path);
      if (cleanPath) {
        fileItems.push({ path: cleanPath, content: f.file_content });
      }
    }
```

**Verify**: `npm run typecheck` → Exits with code 0.

### Step 3: Add test assertion in `tests/vps-runner.test.mts`

In `tests/vps-runner.test.mts`, add a test asserting that passing `../../etc/passwd` or malicious IDs to `getProjectSandboxDir` throws an error and never creates directories outside `.data/sandboxes`:

```ts
test('getProjectSandboxDir throws on path traversal in projectId', () => {
  assert.throws(
    () => getProjectSandboxDir('../outside-target'),
    /Project ID tidak valid/
  );
});
```

**Verify**: `npm test` → Exits with code 0.

## Test plan

- Test: Verify `tests/vps-runner.test.mts` verifies traversal rejection on `projectId`.
- Test: Verify existing 51+ tests pass cleanly.
- Test: Verify `npm run lint` passes without warnings.

## Done criteria

- [ ] `npm run typecheck` exits 0
- [ ] `npm test` exits 0 with new test passing
- [ ] `getProjectSandboxDir` rejects malicious IDs
- [ ] `app/api/projects/[id]/github/route.ts` sanitizes all file paths before Git Trees API call
- [ ] `plans/README.md` status row updated to DONE

## STOP conditions

Stop and report back if:
- Legitimate project IDs in PocketBase or `.data/factory.json` contain characters not matching `/^[a-zA-Z0-9_-]{1,64}$/`.

## Maintenance notes

- Any new file sync or export endpoint must always reuse `sanitizePath` to prevent file path injection.
