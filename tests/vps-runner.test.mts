import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {
  syncProjectFilesToDisk,
  updateSandboxFileOnDisk,
  getSandboxRunnerStatus,
  allocateSandboxPort,
  getSandboxRunnerUrl,
  getProjectSandboxDir,
  sanitizeProjectId,
  SANDBOX_PORT_START,
  SANDBOX_PORT_END,
} from '../lib/vps-runner.ts';

test('syncProjectFilesToDisk creates project files and symlinks node_modules', async () => {
  const tmpDir = path.join(os.tmpdir(), 'test-sandbox-' + Date.now());
  fs.mkdirSync(tmpDir, { recursive: true });

  const dummyFiles = [
    { file_path: 'package.json', file_content: '{"name":"test-app","scripts":{"dev":"next dev"}}' },
    { file_path: 'app/page.tsx', file_content: 'export default function Page(){ return <h1>Halo</h1>; }' },
    { file_path: 'app/layout.tsx', file_content: 'export default function Root({children}: any){ return <html><body>{children}</body></html>; }' },
  ];

  await syncProjectFilesToDisk(tmpDir, dummyFiles as any);

  assert.equal(fs.existsSync(path.join(tmpDir, 'package.json')), true);
  assert.equal(fs.existsSync(path.join(tmpDir, 'app', 'page.tsx')), true);
  assert.equal(fs.existsSync(path.join(tmpDir, 'app', 'layout.tsx')), true);

  // Clean up
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('getSandboxRunnerStatus returns stopped status for unstarted project', () => {
  const status = getSandboxRunnerStatus('unstarted-project-xyz');
  assert.equal(status.status, 'stopped');
  assert.equal(status.port, 3006);
  assert.equal(Array.isArray(status.logs), true);
});

test('allocateSandboxPort allocates within dynamic range and generates appropriate URLs', () => {
  const port = allocateSandboxPort('test-proj-port-1');
  assert.ok(port >= SANDBOX_PORT_START && port <= SANDBOX_PORT_END);

  const url3006 = getSandboxRunnerUrl(3006);
  assert.ok(url3006.includes('sandbox-live') || url3006.includes('3006'));

  const url3008 = getSandboxRunnerUrl(3008);
  assert.ok(url3008.includes('3008'));
});

test('updateSandboxFileOnDisk safely writes updated code and rejects path traversal', () => {
  const projId = 'test-sandbox-update-' + Date.now();
  const ok = updateSandboxFileOnDisk(projId, 'app/page.tsx', 'export const updated = true;');
  assert.equal(ok, true);

  // Path traversal must be blocked
  const bad1 = updateSandboxFileOnDisk(projId, '../../etc/passwd', 'malicious');
  assert.equal(bad1, false);

  const bad2 = updateSandboxFileOnDisk(projId, '/root/.bashrc', 'malicious');
  assert.equal(bad2, false);
});

test('getProjectSandboxDir enforces boundary and rejects path traversal in projectId', () => {
  assert.throws(
    () => getProjectSandboxDir('../outside-target'),
    /Project ID tidak valid/
  );
  assert.throws(
    () => getProjectSandboxDir('test/slash'),
    /Project ID tidak valid/
  );
  assert.throws(
    () => getProjectSandboxDir(''),
    /Project ID tidak valid/
  );

  const safeDir = getProjectSandboxDir('valid_project-123');
  assert.ok(safeDir.includes('valid_project-123'));
});
