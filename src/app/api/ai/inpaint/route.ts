import { NextResponse } from 'next/server';
import { InpaintRequestSchema } from '@/types/ai';
import { getAIProvider, resolveApiKeyFromRequest } from '@/lib/aiProvider';

export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const apiKey = resolveApiKeyFromRequest(req);
    if (!apiKey) {
      return NextResponse.json(
        {
          code: 'MISSING_API_KEY',
          messageTh: 'ยังไม่ได้ตั้งค่าคีย์ AI ระบบจะใช้การกลบพื้นหลังในเครื่องแทน',
          messageEn: 'AI API key not configured; falling back to local patch.',
        },
        { status: 401 }
      );
    }

    const body: unknown = await req.json();
    const parsed = InpaintRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          code: 'INVALID_REQUEST',
          messageTh: 'ข้อมูลคำขอลบพื้นหลังไม่ถูกต้อง',
          messageEn: 'Invalid inpaint request payload.',
        },
        { status: 400 }
      );
    }

    const provider = getAIProvider();
    const result = await provider.inpaintImage({
      apiKey,
      ...parsed.data,
    });

    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json(
      {
        code: 'AI_INPAINT_FAILED',
        messageTh: 'ไม่สามารถฟื้นฟูพื้นหลังด้วย AI ได้ในขณะนี้ ระบบจะใช้การฟื้นฟูพื้นหลังในเครื่องแทน',
        messageEn: 'AI background reconstruction unavailable; using local fallback.',
        detail: message,
      },
      { status: 503 }
    );
  }
}
