import { NextResponse } from 'next/server';
import { RestyleRequestSchema } from '@/types/ai';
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
            'ยังไม่ได้ตั้งค่าคีย์ AI — คุณยังสามารถใช้พรีเซ็ตมู้ดสีและสไลเดอร์ปรับสีในเครื่องได้ทันที หรือเพิ่มคีย์ใน "ตั้งค่าระบบ AI"',
          messageEn:
            'AI API key is not configured — use built-in mood presets or configure your key in AI Settings.',
        },
        { status: 401 }
      );
    }

    const body: unknown = await req.json();
    const parsed = RestyleRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          code: 'INVALID_REQUEST',
          messageTh: 'กรุณาพิมพ์คำสั่งเปลี่ยนมู้ดอย่างน้อย 2 ตัวอักษร',
          messageEn: 'Please provide a valid restyle prompt.',
        },
        { status: 400 }
      );
    }

    const provider = getAIProvider();
    const result = await provider.restyleImage({
      apiKey,
      ...parsed.data,
    });

    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json(
      {
        code: 'AI_RESTYLE_FAILED',
        messageTh:
          'เชื่อมต่อ AI ไม่สำเร็จ — คุณยังสามารถปรับสี โทน มู้ด และแสงเฉพาะมุมแบบแมนนวลได้ทันที',
        messageEn:
          'AI restyle unavailable — you can still use built-in color, tone, and corner lighting controls.',
        detail: message,
      },
      { status: 503 }
    );
  }
}
