import { NextResponse } from 'next/server';
import { AnalyzeRequestSchema } from '@/types/ai';
import { getAIProvider, resolveApiKeyFromRequest } from '@/lib/aiProvider';

export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const apiKey = resolveApiKeyFromRequest(req);
    if (!apiKey) {
      return NextResponse.json(
        {
          code: 'MISSING_API_KEY',
          messageTh:
            'ยังไม่ได้ตั้งค่าคีย์ AI — คุณยังสามารถใช้เครื่องมือตัดแยกชิ้นส่วนและปรับสีแบบแมนนวลได้ทันที หรือเพิ่มคีย์ใน "ตั้งค่าระบบ AI"',
          messageEn:
            'AI API key is not configured — you can use Manual Region Extract and all Color/Mood tools immediately, or configure your key in AI Settings.',
        },
        { status: 401 }
      );
    }

    const body: unknown = await req.json();
    const parsed = AnalyzeRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          code: 'INVALID_REQUEST',
          messageTh: 'ข้อมูลภาพที่ส่งมาไม่ถูกต้อง กรุณาลองใหม่อีกครั้ง',
          messageEn: 'Invalid image analysis request payload.',
          details: parsed.error.flatten(),
        },
        { status: 400 }
      );
    }

    const provider = getAIProvider();
    const result = await provider.analyzeImage({
      apiKey,
      ...parsed.data,
    });

    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json(
      {
        code: 'AI_ANALYZE_FAILED',
        messageTh:
          'เชื่อมต่อ AI ไม่สำเร็จ — คุณยังสามารถใช้เครื่องมือตัดแยกชิ้นส่วนและปรับสีแบบแมนนวลได้ทันที',
        messageEn:
          'Could not connect to AI service — you can immediately use Manual Region Extract and all Color/Mood tools.',
        detail: message,
      },
      { status: 503 }
    );
  }
}
