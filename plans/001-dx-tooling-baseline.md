# Plan 001: Establish DX and Tooling Baseline (ESLint Config & Typecheck Script)

> **Executor instructions**: Follow this plan step by step. Run every
> verification command and confirm the expected result before moving to the
> next step. If anything in the "STOP conditions" section occurs, stop and
> report — do not improvise. When done, update the status row for this plan
> in `plans/README.md` — unless a reviewer dispatched you and told you they
> maintain the index.
>
> **Drift check (run first)**: `git diff --stat c3ce366..HEAD -- package.json .eslintrc.json`
> If any in-scope file changed since this plan was written, compare the
> "Current state" excerpts against the live code before proceeding; on a
> mismatch, treat it as a STOP condition.

## Status

- **Priority**: P1
- **Effort**: S
- **Risk**: LOW
- **Depends on**: none
- **Category**: dx
- **Planned at**: commit `c3ce366`, 2026-11-18

## Why this matters

Currently running `npm run lint` (`next lint`) prompts interactively: `? How would you like to configure ESLint?` because `.eslintrc.json` is missing from the repository root. This causes automated CI/CD pipelines, pre-commit hooks, and non-interactive agent scripts to fail with exit code 1. Additionally, `package.json` lacks a dedicated `typecheck` script, requiring developers to guess or run heavy commands. Fixing this establishes an automated, non-interactive verification baseline for all subsequent plans.

## Current state

- Relevant files:
  - `package.json` — project manifest; contains scripts but lacks `"typecheck"` (lines 6–14)
  - `.eslintrc.json` — missing from repository root

Current excerpt from `package.json`:
```json
  "scripts": {
    "dev": "next dev",
    "build": "next build",
    "start": "next start",
    "lint": "next lint",
    "test": "node --test tests/*.test.mts",
    "deploy:vps": "powershell -ExecutionPolicy Bypass -File ./scripts/deploy-to-vps.ps1",
    "deploy:sh": "bash ./scripts/deploy-to-vps.sh"
  },
```

Conventions to follow:
- JSON formatting with 2 spaces.
- Next.js 15 App Router ESLint standards using `next/core-web-vitals`.

## Commands you will need

| Purpose   | Command            | Expected on success |
|-----------|--------------------|---------------------|
| Install   | `npm install`      | exit 0              |
| Typecheck | `npm run typecheck`| exit 0, no errors   |
| Tests     | `npm test`         | exit 0, 51 pass     |
| Lint      | `npm run lint`     | exit 0, no prompts  |

## Scope

**In scope**:
- `.eslintrc.json` (create)
- `package.json` (add `"typecheck": "tsc --noEmit"` to `"scripts"`)

**Out of scope**:
- Any modifications to `tsconfig.json`, `next.config.js`, or source files in `app/` and `lib/`.
- Adding new lint plugins or stylistic rules that trigger broad refactoring across the codebase.

## Git workflow

- Branch: `advisor/001-dx-tooling-baseline`
- Commit per step; message style: `chore(dx): <description>` (e.g. `chore(dx): add non-interactive eslint config and typecheck script`)
- Do NOT push or open a PR unless instructed by the operator.

## Steps

### Step 1: Create `.eslintrc.json`

Create `.eslintrc.json` in the project root with the standard Next.js core web vitals configuration:

```json
{
  "extends": "next/core-web-vitals",
  "ignorePatterns": [
    ".next/",
    ".data/",
    "node_modules/",
    "public/virtual-office/*.min.js",
    "release.tar.gz"
  ]
}
```

**Verify**: `npm run lint` → Exits with code 0 without interactive prompt.

### Step 2: Add `"typecheck"` script to `package.json`

In `package.json`, add `"typecheck": "tsc --noEmit"` inside the `"scripts"` object directly below `"test"`:

```json
  "scripts": {
    "dev": "next dev",
    "build": "next build",
    "start": "next start",
    "lint": "next lint",
    "test": "node --test tests/*.test.mts",
    "typecheck": "tsc --noEmit",
    "deploy:vps": "powershell -ExecutionPolicy Bypass -File ./scripts/deploy-to-vps.ps1",
    "deploy:sh": "bash ./scripts/deploy-to-vps.sh"
  },
```

**Verify**: `npm run typecheck` → Exits with code 0.

## Test plan

- Verification 1: Run `npm run lint` in a non-interactive shell. Must terminate with exit 0 and zero prompts.
- Verification 2: Run `npm run typecheck`. Must exit with code 0.
- Verification 3: Run `npm test`. All 51 unit tests must continue to pass cleanly.

## Done criteria

Machine-checkable. ALL must hold:

- [ ] `npm run lint` exits 0 without prompt
- [ ] `npm run typecheck` exits 0 with no errors
- [ ] `npm test` exits 0 (51/51 pass)
- [ ] Only `.eslintrc.json` and `package.json` are modified (`git status --short`)
- [ ] `plans/README.md` status row updated to DONE

## STOP conditions

Stop and report back (do not improvise) if:
- `next lint` reports unfixable errors in pre-existing files that require broad architectural modifications.
- `tsc --noEmit` fails on existing code.
- `package.json` has conflicts or unrecognized dependencies.

## Maintenance notes

- Future Next.js version upgrades may deprecate `.eslintrc.json` in favor of `eslint.config.mjs` (flat config). When upgrading to Next.js 16+, migrate to the flat config format.
