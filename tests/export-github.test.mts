import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizePath, slug } from '../lib/ecc-core.ts';
import { diagramToDrawio, isDiagramDoc } from '../lib/drawio.ts';

interface GitTreeItem {
  path: string;
  mode: string;
  type: string;
  content: string;
}

export function formatDocSummary(doc: { doc_type: string; content_json: any }): string {
  const c = doc.content_json ?? {};
  if (doc.doc_type === 'brd_prd') {
    return `${c.brd ?? ''}\n\n${c.prd ?? ''}`;
  }
  return JSON.stringify(c, null, 2);
}

export function prepareGitHubTreeItems(
  files: { file_path: string; file_content: string }[],
  documents: { doc_type: string; content_json: any }[]
): GitTreeItem[] {
  const treeItems: GitTreeItem[] = [];

  // 1. Source files (with path sanitization)
  for (const f of files) {
    const cleanPath = sanitizePath(f.file_path);
    if (cleanPath) {
      treeItems.push({
        path: cleanPath,
        mode: '100644',
        type: 'blob',
        content: f.file_content,
      });
    }
  }

  // 2. Documentation & architecture diagrams
  for (const d of documents) {
    if (isDiagramDoc(d.content_json)) {
      treeItems.push({
        path: `docs/${d.doc_type}.drawio`,
        mode: '100644',
        type: 'blob',
        content: diagramToDrawio(d.content_json, d.content_json.title || d.doc_type),
      });
      treeItems.push({
        path: `docs/${d.doc_type}.mmd`,
        mode: '100644',
        type: 'blob',
        content: d.content_json.mermaid || '',
      });
    } else {
      treeItems.push({
        path: `docs/${d.doc_type}.md`,
        mode: '100644',
        type: 'blob',
        content: formatDocSummary(d),
      });
    }
  }

  return treeItems;
}

test('prepareGitHubTreeItems sanitizes Windows backslashes and relative path prefixes', () => {
  const rawFiles = [
    { file_path: 'app\\layout.tsx', file_content: 'export default function Root() {}' },
    { file_path: './app/page.tsx', file_content: 'export default function Page() {}' },
    { file_path: '../../dangerous.sh', file_content: 'malicious' },
    { file_path: 'components/Header.tsx', file_content: 'export function Header() {}' },
  ];

  const items = prepareGitHubTreeItems(rawFiles, []);

  // Path traversal must be discarded
  assert.equal(items.some((i) => i.path.includes('..')), false);
  // Backslashes must be normalized to forward slashes
  assert.ok(items.some((i) => i.path === 'app/layout.tsx'));
  // Relative leading './' must be stripped
  assert.ok(items.some((i) => i.path === 'app/page.tsx'));
  assert.ok(items.some((i) => i.path === 'components/Header.tsx'));
  assert.equal(items.length, 3);
});

test('prepareGitHubTreeItems converts diagrams into both .drawio XML and .mmd Mermaid', () => {
  const docs = [
    {
      doc_type: 'erd',
      content_json: {
        title: 'Entity Relationship Diagram',
        mermaid: 'erDiagram\n  USER ||--o{ ORDER : places',
        nodes: [{ id: 'user', label: 'User' }, { id: 'order', label: 'Order' }],
        edges: [{ from: 'user', to: 'order', label: 'places' }],
      },
    },
    {
      doc_type: 'brd_prd',
      content_json: {
        brd: '# Business Requirements',
        prd: '# Product Requirements',
        userStories: [{ id: 'US-1', story: 'User story', acceptanceCriteria: ['AC 1'] }],
      },
    },
  ];

  const items = prepareGitHubTreeItems([], docs);

  // Must contain .drawio and .mmd for ERD
  const drawio = items.find((i) => i.path === 'docs/erd.drawio');
  assert.ok(drawio);
  assert.ok(drawio.content.includes('<mxGraphModel'));

  const mmd = items.find((i) => i.path === 'docs/erd.mmd');
  assert.ok(mmd);
  assert.ok(mmd.content.includes('erDiagram'));

  // Must contain .md for markdown docs
  const prd = items.find((i) => i.path === 'docs/brd_prd.md');
  assert.ok(prd);
  assert.ok(prd.content.includes('# Business Requirements'));
});

test('slug and repoName sanitization formats valid GitHub repository names', () => {
  const title1 = 'Klinik & Rekam Medis 2026!';
  const repo1 = slug(title1).replace(/[^a-zA-Z0-9._-]/g, '-');
  assert.equal(repo1, 'klinik-rekam-medis-2026');

  const title2 = 'Kasir POS $$$ Super Speed';
  const repo2 = slug(title2).replace(/[^a-zA-Z0-9._-]/g, '-');
  assert.equal(repo2, 'kasir-pos-super-speed');
});
