# Easy edits Photo

สตูดิโอแยกเลเยอร์ภาพ จัดเลย์เอาต์ ปรับสี/โทน/มู้ดเฉพาะเลเยอร์และเฉพาะมุม พร้อมแก้ไขข้อความภาษาไทย/อังกฤษแบบ Native และส่งออกไฟล์ JPEG / PDF ความละเอียดสูง รองรับทั้ง **มือถือ (Touch-First)** และ **เดสก์ท็อป** (PWA-Ready)

🌐 **ลิงก์ใช้งานออนไลน์ (เปิดได้ทันทีทั้งมือถือและ PC):** https://hinz07.github.io/layermorph-studio/

## การเริ่มต้นใช้งาน (Local Development)

```bash
npm install
cp .env.example .env.local # (ไม่บังคับ สามารถกรอก API Key ในหน้า "ตั้งค่าระบบ AI" ของแอปได้เช่นกัน)
npm run dev
```

เปิดเบราว์เซอร์ไปที่ `http://localhost:3000` (ภาษาเริ่มต้นคือ **ภาษาไทย** และมีปุ่มสลับ `TH | EN` ที่มุมขวาบน)

## การตรวจสอบและสร้างไฟล์สำหรับ Production

```bash
npm run typecheck
npm run build
npm run start
```

## การ Deploy บน Vercel หรือ Cloudflare Pages

- **Vercel:** นำเข้าโปรเจกต์โฟลเดอร์นี้ได้ทันทีแบบ Zero-Config และเพิ่ม `GEMINI_API_KEY` ใน Environment Variables หากต้องการให้ระบบ AI ใช้งานได้ทันทีโดยไม่ต้องกรอกคีย์ในแอป (BYOK ยังคงทำงานได้เสมอ)
- **Cloudflare Pages:** ใช้ `@cloudflare/next-on-pages` หรือ OpenNext adapter ตามมาตรฐาน Next.js App Router
