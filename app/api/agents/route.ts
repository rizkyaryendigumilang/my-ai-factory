import { NextResponse } from 'next/server';
import { z } from 'zod';
import * as store from '@/lib/store';
import { isRunning, startRun } from '@/lib/agent-framework';
import { geminiAvailable } from '@/lib/gemini';
import { VPS_HOST } from '@/lib/vps-config.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const BASE_APPEARANCE = {
  skinTone: '#ffcc80',
  hairStyle: 'short',
  hairColor: '#1e1b4b',
  hairHighlight: null,
  eyebrowStyle: 'thick',
  eyeColor: '#212121',
  facialHair: null,
  facialHairColor: null,
  headwear: null,
  headwearColor: null,
  glasses: null as string | null,
  glassesColor: null as string | null,
  costume: null,
  heldItem: null as string | null,
  deskItem: 'files',
};

const mkAgent = (
  id: string,
  name: string,
  role: string,
  color: string,
  deskId: string,
  appearance: Partial<typeof BASE_APPEARANCE> = {},
  branch = 'UNASSIGNED'
) => ({
  id,
  statusKey: id,
  name,
  role,
  emoji: '',
  color,
  gender: 'M',
  deskId,
  branch,
  appearance: { ...BASE_APPEARANCE, ...appearance },
});

const SOFTWARE_HOUSE_AGENTS = [
  mkAgent('agent-ceo', 'kiky', 'Chief Executive Officer (CEO)', '#f59e0b', 'f_1774039774420_696', { glasses: 'square', glassesColor: '#f59e0b', heldItem: 'coffee', deskItem: 'trophy' }, 'EXECUTIVE'),
  mkAgent('agent-1-pm', 'PM', 'Product Management (BRD/PRD)', '#4ade80', 'f_1773951870486_8255', { hairStyle: 'medium', hairColor: '#ea580c', deskItem: 'plans' }),
  mkAgent('agent-5-ux', 'Stitch', 'UI/UX Designer', '#38bdf8', 'f_1773951840919_325', { hairColor: '#7c3f1d', deskItem: 'chart' }),
  mkAgent('intelligence-risk', 'Scout', 'Cloud & Risk Scout', '#2dd4bf', 'f_1773951847972_3727', { hairStyle: 'buzz', hairColor: '#1e293b', deskItem: 'checklist' }),
  mkAgent('agent-4-analyst', 'Analyst', 'System Analyst (ERD/UML)', '#fb923c', 'f_1773951861290_7181', { hairColor: '#0f172a' }),
  mkAgent('tech-stack-security', 'Security', 'Security Architect', '#f87171', 'f_1773951901321_304', { hairStyle: 'buzz', hairColor: '#64748b' }),
  mkAgent('agent-coder', 'Coder', 'Fullstack Engineer', '#c084fc', 'f_1773951938826_2639', { hairStyle: 'spiky' }),
  mkAgent('agent-hermes', 'Hermes', `Autonomous VPS Agent (${VPS_HOST})`, '#06b6d4', 'f_1774304813756_8330', { hairColor: '#4f46e5', deskItem: 'chart' }),
];

const body = z.object({ projectId: z.string().min(1), resume: z.boolean().optional() });

export async function POST(req: Request) {
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'projectId wajib diisi' }, { status: 400 });
  const { projectId, resume } = parsed.data;

  const project = await store.getOwnedProject(projectId);
  if (!project) return NextResponse.json({ error: 'Proyek tidak ditemukan' }, { status: 404 });
  if (!project.raw_prompt.trim()) return NextResponse.json({ error: 'Ide proyek masih kosong' }, { status: 400 });

  const result = await startRun(projectId, { resume });
  if (result === 'already-running') return NextResponse.json({ error: 'Proyek sedang diproses' }, { status: 409 });
  return NextResponse.json({ ok: true, demo: !geminiAvailable() }, { status: 202 });
}

export async function GET(req: Request) {
  const projectId = new URL(req.url).searchParams.get('projectId');
  if (projectId) {
    const project = await store.getOwnedProject(projectId);
    if (!project) return NextResponse.json({ error: 'Proyek tidak ditemukan' }, { status: 404 });
    return NextResponse.json({
      status: project.status,
      running: isRunning(projectId),
      agents: SOFTWARE_HOUSE_AGENTS,
    });
  }
  return NextResponse.json({ ok: true, agents: SOFTWARE_HOUSE_AGENTS });
}
