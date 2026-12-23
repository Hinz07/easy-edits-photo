import { NextResponse } from 'next/server';
import { clearCanvaTokenCookies } from '@/lib/canvaServer';

export async function POST() {
  await clearCanvaTokenCookies();
  return NextResponse.json({ disconnected: true });
}
