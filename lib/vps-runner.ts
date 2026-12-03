import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn, type ChildProcess } from 'node:child_process';
import type { ProjectFile } from '@/types';
import { VPS_HOST, VPS_URLS } from './vps-config.mjs';

const isVpsEnv = () => Boolean(process.env.NEXT_PUBLIC_APP_URL?.includes(VPS_HOST) || process.platform === 'linux');

/** Reject path traversal / absolute paths / junk (CRIT-02) */
function sanitizeFilePath(p: string): string | null {
  const clean = String(p ?? '').replace(/\\/g, '/').replace(/^\.\//, '').trim();
  if (!clean || clean.startsWith('/') || /^[a-z]:/i.test(clean)) return null;
  if (clean.split('/').some((seg) => seg === '..' || seg === '')) return null;
  if (clean.length > 120) return null;
  return clean;
}

export interface SandboxStatus {
  projectId: string;
  status: 'stopped' | 'starting' | 'running' | 'failed';
  port: number;
  url: string;
  logs: string[];
  pid?: number;
  startedAt?: string;
  error?: string;
}

interface RunnerInstance {
  projectId: string;
  process?: ChildProcess;
  port: number;
  status: 'stopped' | 'starting' | 'running' | 'failed';
  logs: string[];
  startedAt?: string;
  error?: string;
}

const g = globalThis as unknown as { __factorySandboxes?: Map<string, RunnerInstance> };
const runners = (g.__factorySandboxes ??= new Map<string, RunnerInstance>());

export const DEFAULT_SANDBOX_PORT = 3006;
export const SANDBOX_PORT_START = 3006;
export const SANDBOX_PORT_END = 3015;

/**
 * Returns a URL for the given sandbox port based on hosting environment.
 */
export function getSandboxRunnerUrl(port: number): string {
  if (!isVpsEnv()) return `http://localhost:${port}`;
  return VPS_URLS.sandbox(port, DEFAULT_SANDBOX_PORT);
}

/**
 * Allocates the next available port in range 3006-3015 to allow multi-tenant live sandboxes.
 */
export function allocateSandboxPort(projectId: string): number {
  const existing = runners.get(projectId);
  if (existing && existing.port && existing.status !== 'stopped') return existing.port;

  const usedPorts = new Set(
    Array.from(runners.values())
      .filter((r) => r.status === 'running' || r.status === 'starting')
      .map((r) => r.port)
  );

  for (let p = SANDBOX_PORT_START; p <= SANDBOX_PORT_END; p++) {
    if (!usedPorts.has(p)) return p;
  }

  return DEFAULT_SANDBOX_PORT;
}

export function getBaseSandboxDir(): string {
  if (process.platform === 'linux' && fs.existsSync('/srv/www')) {
    const dir = '/srv/www/sandboxes';
    if (!fs.existsSync(dir)) {
      try {
        fs.mkdirSync(dir, { recursive: true });
      } catch {
        return path.join(process.cwd(), '.data', 'sandboxes');
      }
    }
    return dir;
  }
  const dir = path.join(process.cwd(), '.data', 'sandboxes');
  if (!fs.existsSync(dir)) {
    try {
      fs.mkdirSync(dir, { recursive: true });
    } catch {}
  }
  return dir;
}

export function sanitizeProjectId(id: string): string {
  const clean = String(id ?? '').replace(/[^a-zA-Z0-9_-]/g, '').trim();
  if (!clean || clean.length > 64 || clean !== id) {
    throw new Error('Project ID tidak valid atau mengandung karakter terlarang');
  }
  return clean;
}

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

/**
 * Synchronizes file records from the database to disk, and links node_modules.
 */
export async function syncProjectFilesToDisk(
  targetDir: string,
  files: ProjectFile[],
  port: number = DEFAULT_SANDBOX_PORT
): Promise<number> {
  let count = 0;
  const resolvedTarget = path.resolve(targetDir);
  for (const f of files) {
    const cleanPath = sanitizeFilePath(f.file_path);
    if (!cleanPath) continue; // Block traversal or absolute paths

    const fullPath = path.resolve(resolvedTarget, cleanPath);
    // Boundary check: ensure fullPath is strictly inside targetDir
    if (!fullPath.startsWith(resolvedTarget + path.sep) && fullPath !== resolvedTarget) {
      continue;
    }

    const parent = path.dirname(fullPath);
    if (!fs.existsSync(parent)) {
      fs.mkdirSync(parent, { recursive: true });
    }
    fs.writeFileSync(fullPath, f.file_content, 'utf-8');
    count++;
  }

  // Ensure node_modules symlink/junction exists so npm install is zero-cost
  const targetNodeModules = path.join(targetDir, 'node_modules');
  if (!fs.existsSync(targetNodeModules)) {
    const sourceNodeModules = path.join(process.cwd(), 'node_modules');
    if (fs.existsSync(sourceNodeModules)) {
      try {
        const type = process.platform === 'win32' ? 'junction' : 'dir';
        fs.symlinkSync(sourceNodeModules, targetNodeModules, type);
      } catch {
        // Continue if symlink permission not available
      }
    }
  }

  // Ensure basePath is configured for Caddy subpath reverse proxy
  if (isVpsEnv()) {
    const basePath = port === DEFAULT_SANDBOX_PORT ? '/sandbox-live' : `/sandbox/${port}`;
    const nextConfigPath = path.join(targetDir, 'next.config.mjs');
    const nextConfigJsPath = path.join(targetDir, 'next.config.js');
    const nextConfigTsPath = path.join(targetDir, 'next.config.ts');

    if (!fs.existsSync(nextConfigPath) && !fs.existsSync(nextConfigJsPath) && !fs.existsSync(nextConfigTsPath)) {
      fs.writeFileSync(
        nextConfigPath,
        `/** @type {import('next').NextConfig} */\nconst nextConfig = {\n  basePath: '${basePath}',\n  reactStrictMode: false,\n};\nexport default nextConfig;\n`,
        'utf-8'
      );
    } else {
      const activePath = fs.existsSync(nextConfigPath)
        ? nextConfigPath
        : fs.existsSync(nextConfigJsPath)
        ? nextConfigJsPath
        : nextConfigTsPath;
      let content = fs.readFileSync(activePath, 'utf-8');
      if (!content.includes('basePath')) {
        content = content.replace(/(const\s+nextConfig\s*=\s*{)/, `$1\n  basePath: '${basePath}',`);
        fs.writeFileSync(activePath, content, 'utf-8');
      }
    }
  }

  return count;
}

/**
 * Updates a specific file in the sandbox directory on disk so that live
 * next dev runners immediately hot-reload the updated code.
 */
export function updateSandboxFileOnDisk(projectId: string, filePath: string, content: string): boolean {
  try {
    const cleanPath = sanitizeFilePath(filePath);
    if (!cleanPath) return false;
    const sandboxDir = getProjectSandboxDir(projectId);
    const resolvedTarget = path.resolve(sandboxDir);
    const fullPath = path.resolve(resolvedTarget, cleanPath);
    if (!fullPath.startsWith(resolvedTarget + path.sep) && fullPath !== resolvedTarget) {
      return false;
    }
    const parent = path.dirname(fullPath);
    if (!fs.existsSync(parent)) {
      fs.mkdirSync(parent, { recursive: true });
    }
    fs.writeFileSync(fullPath, content, 'utf-8');
    return true;
  } catch {
    return false;
  }
}

export function getSandboxRunnerStatus(projectId: string): SandboxStatus {
  const r = runners.get(projectId);
  const port = r?.port ?? allocateSandboxPort(projectId);
  const url = getSandboxRunnerUrl(port);

  if (!r) {
    return {
      projectId,
      status: 'stopped',
      port,
      url,
      logs: [],
    };
  }

  return {
    projectId,
    status: r.status,
    port: r.port,
    url,
    logs: r.logs.slice(-50),
    pid: r.process?.pid,
    startedAt: r.startedAt,
    error: r.error,
  };
}

export async function stopSandboxRunner(projectId: string): Promise<void> {
  const r = runners.get(projectId);
  if (r?.process) {
    const pid = r.process.pid;
    try {
      r.process.kill('SIGTERM');
      // Force kill after 3 seconds if not gracefully stopped
      setTimeout(() => {
        try {
          if (pid && !r.process?.killed) {
            process.kill(pid, 'SIGKILL');
          }
        } catch {}
      }, 3000);
    } catch {}
    r.status = 'stopped';
    r.logs.push('[Runner] Proses dihentikan dengan aman.');
  }
}

export async function removeProjectSandbox(projectId: string): Promise<boolean> {
  const safeId = sanitizeProjectId(projectId);
  await stopSandboxRunner(safeId);
  runners.delete(safeId);
  const dir = path.join(getBaseSandboxDir(), safeId);
  if (fs.existsSync(dir)) {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

export async function startSandboxRunner(
  projectId: string,
  files: ProjectFile[],
  requestedPort?: number
): Promise<SandboxStatus> {
  // Pre-spawn RAM Check: if VPS free RAM < 150MB, trigger eager cleanup
  const freeMemMb = Math.round(os.freemem() / (1024 * 1024));
  if (freeMemMb < 150) {
    try {
      const { runCleanupCycle } = await import('./cleanup');
      await runCleanupCycle();
    } catch {}
  }

  // Allocate port (dynamic multi-tenant)
  const port = requestedPort ?? allocateSandboxPort(projectId);

  // If another sandbox occupies this port, stop it first
  for (const [id, active] of runners.entries()) {
    if (id !== projectId && active.port === port && active.status !== 'stopped') {
      await stopSandboxRunner(id);
    }
  }

  const sandboxDir = getProjectSandboxDir(projectId);
  await syncProjectFilesToDisk(sandboxDir, files, port);

  const instance: RunnerInstance = {
    projectId,
    port,
    status: 'starting',
    logs: [
      `[Runner] Menyiapkan direktori sandbox: ${sandboxDir}`,
      `[Runner] Alokasi port sandbox: ${port} (Batas V8 RAM: 256MB)`,
      `[Runner] Mem-boot Next.js dev server pada port ${port}...`,
    ],
    startedAt: new Date().toISOString(),
  };
  runners.set(projectId, instance);

  // Locate next binary
  const nextBin = path.join(process.cwd(), 'node_modules', '.bin', process.platform === 'win32' ? 'next.cmd' : 'next');
  const cmd = fs.existsSync(nextBin) ? nextBin : 'npx';
  const args = fs.existsSync(nextBin) ? ['dev', '-p', String(port)] : ['next', 'dev', '-p', String(port)];

  try {
    // Clean, isolated environment for the sandbox process (CRIT-01: prevent host secret leakage)
    const isolatedEnv: NodeJS.ProcessEnv = {
      PATH: process.env.PATH || '',
      SYSTEMROOT: process.env.SYSTEMROOT || '',
      HOME: process.env.HOME || '',
      USER: process.env.USER || '',
      TEMP: process.env.TEMP || '',
      TMP: process.env.TMP || '',
      PORT: String(port),
      NODE_ENV: 'development',
      NODE_OPTIONS: `${process.env.NODE_OPTIONS || ''} --max-old-space-size=256`.trim(),
      NEXT_TELEMETRY_DISABLED: '1',
    };

    const proc = spawn(cmd, args, {
      cwd: sandboxDir,
      env: isolatedEnv,
      shell: process.platform === 'win32',
    });

    instance.process = proc;

    proc.stdout?.on('data', (d) => {
      const text = d.toString('utf8');
      text.split('\n').forEach((line: string) => {
        const clean = line.trimEnd();
        if (clean) {
          instance.logs.push(clean);
          if (instance.logs.length > 100) instance.logs.shift();
        }
      });
      if (text.includes('Ready in') || text.includes('ready') || text.includes('Local:')) {
        instance.status = 'running';
      }
    });

    proc.stderr?.on('data', (d) => {
      const text = d.toString('utf8');
      text.split('\n').forEach((line: string) => {
        const clean = line.trimEnd();
        if (clean) {
          instance.logs.push(`[stderr] ${clean}`);
          if (instance.logs.length > 100) instance.logs.shift();
        }
      });
    });

    proc.on('exit', (code) => {
      instance.status = code === 0 || code === null ? 'stopped' : 'failed';
      instance.logs.push(`[Runner] Proses berhenti (exit code: ${code})`);
      if (code !== 0 && code !== null) {
        instance.error = `Proses keluar dengan kode error ${code}`;
      }
    });

    proc.on('error', (err) => {
      instance.status = 'failed';
      instance.error = err.message;
      instance.logs.push(`[Runner] Error: ${err.message}`);
    });

    setTimeout(() => {
      if (instance.status === 'starting') {
        instance.status = 'running';
      }
    }, 3500);

    return getSandboxRunnerStatus(projectId);
  } catch (err: any) {
    instance.status = 'failed';
    instance.error = err?.message;
    return getSandboxRunnerStatus(projectId);
  }
}
