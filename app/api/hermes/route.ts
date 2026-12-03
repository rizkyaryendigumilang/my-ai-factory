import { NextResponse } from 'next/server';
import { VPS_HOST, VPS_URLS } from '@/lib/vps-config.mjs';

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json({
    ok: true,
    vps: {
      host: VPS_HOST,
      hermesUrl: VPS_URLS.hermes,
      dashboardUrl: VPS_URLS.hermesProfile(),
      gatewayUrl: VPS_URLS.router9,
      internalPort: 9119,
      service: 'hermes-dashboard.service',
    },
    status: 'configured',
  });
}
