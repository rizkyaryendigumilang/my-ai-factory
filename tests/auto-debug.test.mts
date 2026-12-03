import test from 'node:test';
import assert from 'node:assert/strict';

export interface AutoDebugFileTarget {
  file_path: string;
  file_content: string;
}

export function selectTargetDebugFile(
  files: AutoDebugFileTarget[],
  errorMessage: string
): AutoDebugFileTarget | null {
  if (!files || files.length === 0) return null;
  const rawError = String(errorMessage || '').trim();
  if (!rawError) return null;

  // 1. Direct match in error message
  const directMatch = files.find((f) => rawError.includes(f.file_path));
  if (directMatch) return directMatch;

  // 2. Fallback to main page or preview or first file
  return (
    files.find((f) => f.file_path.includes('page.tsx')) ||
    files.find((f) => f.file_path.includes('preview.html')) ||
    files[0]
  );
}

export function validateAutoDebugRequest(
  errorMessage: string,
  filesCount: number
): { valid: boolean; error?: string } {
  if (!errorMessage || !errorMessage.trim()) {
    return { valid: false, error: 'Pesan error wajib disertakan' };
  }
  if (filesCount === 0) {
    return {
      valid: false,
      error: 'Belum ada berkas kode pada proyek ini. Jalankan perakitan terlebih dahulu.',
    };
  }
  return { valid: true };
}

test('selectTargetDebugFile accurately locates offending file from stack trace', () => {
  const dummyFiles: AutoDebugFileTarget[] = [
    { file_path: 'app/layout.tsx', file_content: 'export default function Root() {}' },
    { file_path: 'app/page.tsx', file_content: 'export default function Page() { throw new Error(); }' },
    { file_path: 'components/Button.tsx', file_content: 'export function Button() {}' },
  ];

  // Specific stack trace
  const stack = `TypeError: Cannot read properties of undefined (reading 'title')
    at Page (app/page.tsx:14:21)
    at renderWithHooks (node_modules/react-dom/...)`;

  const target = selectTargetDebugFile(dummyFiles, stack);
  assert.ok(target);
  assert.equal(target?.file_path, 'app/page.tsx');
});

test('selectTargetDebugFile falls back to page.tsx or first file when error has no file marker', () => {
  const dummyFiles: AutoDebugFileTarget[] = [
    { file_path: 'components/Header.tsx', file_content: 'export function Header() {}' },
    { file_path: 'app/page.tsx', file_content: 'export default function Page() {}' },
  ];

  const target = selectTargetDebugFile(dummyFiles, 'Unhandled runtime exception: Network error');
  assert.ok(target);
  assert.equal(target?.file_path, 'app/page.tsx');
});

test('selectTargetDebugFile returns null when project has no files or empty error', () => {
  assert.equal(selectTargetDebugFile([], 'Some error'), null);
  assert.equal(selectTargetDebugFile([{ file_path: 'app/page.tsx', file_content: '' }], ''), null);
});

test('validateAutoDebugRequest enforces required parameters and pre-conditions', () => {
  const emptyErr = validateAutoDebugRequest('', 5);
  assert.equal(emptyErr.valid, false);
  assert.equal(emptyErr.error, 'Pesan error wajib disertakan');

  const zeroFiles = validateAutoDebugRequest('SyntaxError: Unexpected token', 0);
  assert.equal(zeroFiles.valid, false);
  assert.equal(zeroFiles.error, 'Belum ada berkas kode pada proyek ini. Jalankan perakitan terlebih dahulu.');

  const valid = validateAutoDebugRequest('SyntaxError: Unexpected token', 3);
  assert.equal(valid.valid, true);
});
