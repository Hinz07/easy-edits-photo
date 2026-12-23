import { NextResponse } from 'next/server';
import { getCanvaConfig, getValidCanvaAccessToken } from '@/lib/canvaServer';

export async function GET(req: Request) {
  const cfg = getCanvaConfig(req.url);
  if (!cfg.configured) {
    return NextResponse.json({
      configured: false,
      connected: false,
      redirectUri: cfg.redirectUri,
    });
  }

  const token = await getValidCanvaAccessToken(req.url);
  return NextResponse.json({
    configured: true,
    connected: Boolean(token),
    redirectUri: cfg.redirectUri,
  });
}
