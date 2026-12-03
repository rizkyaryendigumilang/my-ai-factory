import { NextResponse } from 'next/server';
import { VPS_URLS } from '@/lib/vps-config.mjs';

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json({
    ok: true,
    token: process.env.GATEWAY_TOKEN || '',
    wsPort: 3005,
    gatewayProtocol: 4,
    gatewayUrl: VPS_URLS.hermes,
  });
}
