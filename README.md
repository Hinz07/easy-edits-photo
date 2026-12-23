# Easy edits Photo

สตูดิโอแยกเลเยอร์ภาพ จัดเลย์เอาต์ ปรับสี/โทน/มู้ดเฉพาะเลเยอร์และเฉพาะมุม พร้อมระบบอ่าน-ลบ-แก้ไขข้อความภาษาไทย/อังกฤษในเครื่อง และการเชื่อมต่อส่งงานแยกเลเยอร์เข้า **Canva** รองรับทั้ง **มือถือ (Touch-First)** และ **เดสก์ท็อป** (PWA-Ready)

🌐 **ลิงก์ใช้งานออนไลน์ทันที (GitHub Pages):** https://hinz07.github.io/easy-edits-photo/

## การเปิดใช้งาน Canva Connect 1 คลิก (ฟรีบน Vercel)

เพื่อให้กดปุ่ม **"เชื่อมต่อบัญชี Canva"** ครั้งเดียวแล้วส่งภาพ/เลเยอร์ไปรับลิงก์แก้ไขบน Canva (`edit_url`) ได้อัตโนมัติ (ต้องใช้ Backend OAuth 2.0 PKCE):

1. สร้าง Integration ฟรีที่ [Canva Developer Portal](https://www.canva.com/developers/)
2. เปิด Scopes: `design:content:write`, `design:meta:read`, `asset:read`, `asset:write`
3. Deploy คลังโค้ดนี้บน **Vercel** (ฟรี) และเพิ่ม Environment Variables:
   - `CANVA_CLIENT_ID`
   - `CANVA_CLIENT_SECRET`
4. ตั้งค่า **Authorized Redirect URL** ใน Canva Developer Portal เป็น:
   `https://<โดเมน-vercel-ของคุณ>/api/canva/callback`

*(หากยังไม่ได้ตั้งค่าบน Vercel สามารถกด **"ดาวน์โหลดไฟล์ .pptx สำหรับ Canva"** จากปุ่ม Canva ได้ทันที แล้วลากไฟล์ `.pptx` เข้า Canva เพื่อแก้ไขทุกเลเยอร์ได้เลย!)*

## การรันพัฒนาบนเครื่อง (Local Development)

```bash
npm install
cp .env.example .env.local
npm run dev
```
