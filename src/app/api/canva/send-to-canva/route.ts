import { NextResponse } from 'next/server';
import {
  getCanvaConfig,
  getValidCanvaAccessToken,
  importImageWithCanvaMagicLayers,
  importPptxToCanva,
} from '@/lib/canvaServer';

export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const cfg = getCanvaConfig(req.url);
    if (!cfg.configured) {
      return NextResponse.json(
        {
          code: 'CANVA_NOT_CONFIGURED',
          messageTh:
            'เซิร์ฟเวอร์ยังไม่ได้ตั้งค่า CANVA_CLIENT_ID และ CANVA_CLIENT_SECRET กรุณาตั้งค่าบน Vercel หรือดาวน์โหลดไฟล์ .pptx ไปโยนเข้า Canva ได้ทันที',
          messageEn:
            'CANVA_CLIENT_ID and CANVA_CLIENT_SECRET are not configured on the server. Configure them on Vercel or download the layered .pptx to import into Canva.',
        },
        { status: 503 }
      );
    }

    const accessToken = await getValidCanvaAccessToken(req.url);
    if (!accessToken) {
      return NextResponse.json(
        {
          code: 'CANVA_UNAUTHORIZED',
          messageTh: 'กรุณากด "เชื่อมต่อบัญชี Canva" ก่อนส่งงานเข้า Canva',
          messageEn: 'Please connect your Canva account first before sending designs to Canva.',
        },
        { status: 401 }
      );
    }

    const formData = await req.formData();
    const mode = String(formData.get('mode') || 'layered-pptx');
    const title = String(formData.get('title') || 'Easy edits Photo').trim();
    const file = formData.get('file');

    if (!(file instanceof File)) {
      return NextResponse.json(
        {
          code: 'MISSING_FILE',
          messageTh: 'ไม่พบไฟล์ที่จะส่งเข้า Canva กรุณาลองใหม่อีกครั้ง',
          messageEn: 'No file provided for Canva import.',
        },
        { status: 400 }
      );
    }

    const bytes = Buffer.from(await file.arrayBuffer());

    if (mode === 'magic-layers') {
      const result = await importImageWithCanvaMagicLayers({
        accessToken,
        imageBuffer: bytes,
        filename: file.name || 'image.png',
        title,
      });
      return NextResponse.json({ ...result, mode: 'magic-layers' }, { status: 200 });
    }

    const result = await importPptxToCanva({
      accessToken,
      pptxBuffer: bytes,
      title,
    });

    return NextResponse.json({ ...result, mode: 'layered-pptx' }, { status: 200 });
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'Unknown error';
    const isQuota = detail.includes('CANVA_CREDIT_QUOTA_EXCEEDED');

    return NextResponse.json(
      {
        code: isQuota ? 'CANVA_CREDIT_QUOTA_EXCEEDED' : 'CANVA_IMPORT_ERROR',
        messageTh: isQuota
          ? 'โควต้า Canva Magic Layers AI เต็มแล้ว กรุณาเลือกส่งแบบ "เลเยอร์จาก Easy edits Photo (.pptx)" แทน (ฟรี ไม่หักเครดิต AI)'
          : 'ไม่สามารถส่งงานเข้า Canva ได้ในขณะนี้ กรุณาลองใหม่หรือดาวน์โหลดไฟล์ .pptx เพื่อนำเข้า Canva ด้วยตนเอง',
        messageEn: isQuota
          ? 'Canva Magic Layers AI credit quota exceeded. Switch to "Layered .pptx from Easy edits Photo" instead (zero AI credits).'
          : 'Unable to send design to Canva right now. Please retry or download the layered .pptx file.',
        detail,
      },
      { status: isQuota ? 402 : 502 }
    );
  }
}
