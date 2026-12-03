# Plan 004: Strengthen SSRF Private Subnet Filtering in Security Scanner

> **Executor instructions**: Follow this plan step by step. Run every
> verification command and confirm the expected result before moving to the
> next step. If anything in the "STOP conditions" section occurs, stop and
> report — do not improvise. When done, update the status row for this plan
> in `plans/README.md` — unless a reviewer dispatched you and told you they
> maintain the index.
>
> **Drift check (run first)**: `git diff --stat c3ce366..HEAD -- lib/security-scanner.ts tests/security-audit.test.mts`
> If any in-scope file changed since this plan was written, compare the
> "Current state" excerpts against the live code before proceeding; on a
> mismatch, treat it as a STOP condition.

## Status

- **Priority**: P2
- **Effort**: S
- **Risk**: LOW
- **Depends on**: plans/001-dx-tooling-baseline.md
- **Category**: security
- **Planned at**: commit `c3ce366`, 2026-11-18

## Why this matters

The factory provides SSRF protection via `isSafeExternalUrl` in `lib/security-scanner.ts` when validating Hermes VPS endpoints, router URLs, and design reference links. Currently, `isSafeExternalUrl` only filters loopback (`127.*`, `localhost`) and AWS link-local metadata (`169.254.*`). It does not filter RFC 1918 private IP subnets (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`) or alternative representations. A user-provided endpoint could target internal VPC services (such as PocketBase, Redis, or cloud internal metadata). Strengthening this validator prevents lateral internal reconnaissance.

## Current state

- Relevant files:
  - `lib/security-scanner.ts` — contains `isSafeExternalUrl(urlStr: string)` (lines 202–223)
  - `tests/security-audit.test.mts` — tests for SSRF validation (lines 15–28)

Current excerpt from `lib/security-scanner.ts`:
```ts
export function isSafeExternalUrl(urlStr: string): { safe: boolean; error?: string } {
  try {
    const u = new URL(urlStr);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') {
      return { safe: false, error: 'Protokol harus http: atau https:' };
    }
    const host = u.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.startsWith('127.') ||
      host.startsWith('169.254.')
    ) {
      return { safe: false, error: 'Akses ke loopback atau cloud metadata dilarang demi keamanan (SSRF Protection)' };
    }
    return { safe: true };
  } catch {
    return { safe: false, error: 'Format URL tidak valid' };
  }
}
```

Repo conventions:
- Return object `{ safe: boolean; error?: string }`.
- Deterministic regex or IP parsing without external heavy dependencies.

## Commands you will need

| Purpose   | Command            | Expected on success |
|-----------|--------------------|---------------------|
| Typecheck | `npm run typecheck`| exit 0, no errors   |
| Tests     | `npm test`         | exit 0, all pass    |
| Lint      | `npm run lint`     | exit 0              |

## Scope

**In scope**:
- `lib/security-scanner.ts`
- `tests/security-audit.test.mts`

**Out of scope**:
- Modifying production network configurations.
- Modifying `lib/hermes-client.ts` endpoint logic.

## Git workflow

- Branch: `advisor/004-ssrf-private-subnet-filter`
- Commit message: `fix(security): expand ssrf validator to block rfc1918 private subnets`

## Steps

### Step 1: Update `isSafeExternalUrl` in `lib/security-scanner.ts`

Expand `isSafeExternalUrl` to check:
1. Standard loopback & link-local (`127.*`, `169.254.*`, `localhost`, `0.0.0.0`, `::1`).
2. Private subnets:
   - `10.0.0.0/8` (`/^10\./`)
   - `172.16.0.0/12` (`/^172\.(1[6-9]|2[0-9]|3[0-1])\./`)
   - `192.168.0.0/16` (`/^192\.168\./`)
   - Carrier-grade NAT `100.64.0.0/10` (`/^100\.(6[4-9]|[7-9][0-9]|1[0-1][0-9]|12[0-7])\./`)
   - IPv6 Unique Local (`/^fc00:/i`, `/^fd[0-9a-f]{2}:/i`)

Target implementation:
```ts
export function isSafeExternalUrl(urlStr: string): { safe: boolean; error?: string } {
  try {
    const u = new URL(urlStr);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') {
      return { safe: false, error: 'Protokol harus http: atau https:' };
    }
    const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, '');

    // Loopback, wildcard, and cloud metadata
    if (
      host === 'localhost' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host === '127.0.0.1' ||
      host.startsWith('127.') ||
      host.startsWith('169.254.')
    ) {
      return { safe: false, error: 'Akses ke loopback atau cloud metadata dilarang demi keamanan (SSRF Protection)' };
    }

    // RFC 1918 Private IPv4 Ranges & CGNAT
    if (
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(host) ||
      /^100\.(6[4-9]|[7-9][0-9]|1[0-1][0-9]|12[0-7])\./.test(host)
    ) {
      return { safe: false, error: 'Akses ke subnet jaringan privat (RFC 1918) dilarang demi keamanan' };
    }

    // IPv6 Private & Local ranges
    if (/^(fc00|fd[0-9a-f]{2}|fe80):/i.test(host)) {
      return { safe: false, error: 'Akses ke alamat IPv6 lokal atau privat dilarang' };
    }

    return { safe: true };
  } catch {
    return { safe: false, error: 'Format URL tidak valid' };
  }
}
```

**Verify**: `npm run typecheck` → Exits with code 0.

### Step 2: Update and expand tests in `tests/security-audit.test.mts`

In `tests/security-audit.test.mts`, verify that `isSafeExternalUrl` now blocks:
- `http://10.0.1.5:8080`
- `http://192.168.1.1`
- `http://172.20.0.10`
- while continuing to permit legitimate external endpoints:
- `https://api.openai.com/v1`
- `https://43.156.236.102:8444/v1` (the public production Hermes IP)

**Verify**: `npm test` → All tests pass cleanly.

## Test plan

- Test 1: Run `npm test` and verify that `isSafeExternalUrl` passes all private IP test assertions.
- Test 2: Run `npm run lint` and verify clean code formatting.

## Done criteria

- [ ] `isSafeExternalUrl` blocks `10.*`, `192.168.*`, `172.16-31.*`, and `100.64-127.*`
- [ ] `tests/security-audit.test.mts` asserts private subnets are rejected
- [ ] Existing allowed endpoints (such as `https://43.156.236.102:8444`) continue to pass
- [ ] `npm test` exits 0
- [ ] `plans/README.md` status row updated to DONE

## STOP conditions

Stop and report back if:
- Legitimate production integrations require connecting to private 10.x / 192.168.x endpoints without public DNS/IP.

## Maintenance notes

- If internal VPC service discovery is needed in a future microservices architecture, introduce an explicit allowlist configuration in `.env` rather than loosening the general validator.
