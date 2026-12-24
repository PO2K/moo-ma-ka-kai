# คิดแต่ไม่ถึง

เกมไพ่ทายกฎลับ ธีมผักผลไม้ แบบเล่นหลายเครื่อง หน้าเว็บเขียนด้วย Svelte 5 + Vite ส่วน server เป็น Cloudflare Worker + Durable Objects (ใช้แพ็กเกจฟรีได้)

## โครงสร้าง

```
shared/protocol.ts            type ของข้อความที่ client กับ server คุยกัน (ใช้ร่วมกันทั้งสองฝั่ง)
worker/index.ts               Worker (routing) + Durable Object `Room` ที่เก็บสถานะห้องและตรวจทุกการลงไพ่
worker/rules.ts               รายการโจทย์
src/main.ts                   จุดเริ่มของหน้าเว็บ
src/App.svelte                เลือกหน้าจอตามสถานะ
src/lib/game.svelte.ts        store ของเกม ($state) + WebSocket + action ทั้งหมด
src/lib/sound.ts              เสียงแจ้งเตือน (Web Audio) และการเลือกว่าเหตุการณ์ไหนมีเสียง
src/lib/table.ts              ข้อมูลบนโต๊ะที่หลายหน้าจอใช้ร่วมกัน (ไพ่ชุดล่าสุด ผู้ชม)
src/lib/Card.svelte           การ์ด 1 ใบ (DOM ใช้ในหน้าแรกและมุมมอง 2D)
src/lib/Table3D.svelte        ตัวห่อ three.js ให้เป็น Svelte component
src/lib/three/layout.ts       ตำแหน่งของไพ่ ที่นั่ง และกล้องบนโต๊ะ 3D (คำนวณล้วน ไม่มี WebGL)
src/lib/three/TableScene.ts   ฉาก three.js: mesh, animation, การแตะเลือกไพ่
src/lib/three/textures.ts     วาดหน้าไพ่ หลังไพ่ และป้ายชื่อลง canvas เป็น texture
src/screens/                  Home, Lobby, Play, End
src/app.css                   design token และ style ที่ใช้ร่วมกัน
```

ห้องหนึ่งห้องคือ Durable Object หนึ่งตัว ทุกเครื่องต่อ WebSocket เข้ามา server ส่งให้แต่ละคนเห็นเฉพาะไพ่ในมือตัวเอง ส่วนโจทย์ลับส่งให้คนรู้กฎคนเดียวจนกว่าจะจบรอบ ห้องที่ไม่มีใครใช้เกิน 24 ชั่วโมงจะถูกลบเอง

## โต๊ะ 3D

หน้าเล่นเกมใช้โต๊ะ 3D (three.js) เป็นค่าเริ่มต้น ไพ่ในมือ กองกลาง ไพ่ที่รอตัดสิน และคู่แข่งอยู่ในฉากทั้งหมด แตะไพ่ในมือเพื่อเลือก แล้วกดปุ่มลงไพ่ด้านล่าง

- มีลิงก์ "มุมมอง 2D" สลับกลับไปหน้ากระดานแบบเดิมได้ และแอปจะสลับให้เองถ้าเครื่องเปิด WebGL ไม่ได้
- three.js ถูกโหลดแยกเฉพาะตอนเข้าหน้าเล่น (ประมาณ 140 kB gzip) หน้าแรกและล็อบบี้ไม่ได้โหลด
- ฉากจะ render เฉพาะตอนมีอะไรขยับ พอไพ่นิ่งแล้วจะหยุด loop เพื่อประหยัดแบต
- ปรับมุมกล้องและตำแหน่งต่าง ๆ ได้ที่ `src/lib/three/layout.ts` (`elevationFor`, `HAND_Z`, `seatsFor`)

## เสียง ผู้ชม และจอใหญ่

- **เสียงแจ้งเตือน:** สังเคราะห์ด้วย Web Audio ใน `src/lib/sound.ts` (ไม่มีไฟล์เสียง) ดังตอนถึงตาเรา (ลงไพ่หรือทายกฎ) ตอนมีไพ่หรือคำท้ารอคนรู้กฎตัดสิน ตอนตัดสินว่าผ่านหรือไม่ผ่าน และตอนจบรอบ ปิดเปิดได้ที่มุมขวาบน เบราว์เซอร์จะยังไม่ให้เสียงดังจนกว่าจะแตะหน้าจอครั้งแรก
- **ไพ่ชุดล่าสุด:** ไพ่ที่ผ่านชุดล่าสุดมีขอบขาวเรืองแสง ทั้งมุมมอง 3D และ 2D
- **ผู้ชม:** คนที่เข้าห้องกลางรอบจะเป็นผู้ชมของรอบนั้น แล้วได้ไพ่เองในรอบถัดไป
- **จอใหญ่:** หน้าต่างกว้างตั้งแต่ 900px หน้าเล่นเกมจะขยายและมีแผงด้านขวา แสดงผู้เล่น ผู้ชม และไพ่ที่ลงไปล่าสุด บนโต๊ะ 3D กองกลางจะขยับไปทางซ้าย ส่วนไพ่ที่รอตัดสินอยู่ทางขวา

## รันในเครื่อง

เปิดสอง terminal:

```bash
npm install
npm run dev:worker   # server ที่ http://localhost:8787
npm run dev          # หน้าเว็บ (Vite + HMR) ที่ http://localhost:5173 โดย proxy /api ไปหา worker
```

หรือ `npm run preview` เพื่อ build แล้วรันทุกอย่างผ่าน wrangler ที่พอร์ต 8787 แบบเดียวกับตอน deploy

แท็บในเบราว์เซอร์เดียวกันจะถูกนับเป็นคนเดียวกัน (ใช้ token ใน localStorage) ถ้าจะลองหลายคนให้ใช้หน้าต่าง incognito หรือเบราว์เซอร์คนละตัว

## Deploy

```bash
npx wrangler login
npm run deploy       # vite build แล้ว wrangler deploy
```

จะได้ URL รูปแบบ `https://krai-mai-ru.<subdomain>.workers.dev` ส่งลิงก์นี้ให้เพื่อนได้เลย หรือส่งลิงก์ที่มี `#room-1234` ต่อท้ายเพื่อให้เข้าห้องตรง ๆ

## คำสั่งอื่น

```bash
npm run check        # svelte-check (type-check ฝั่ง src/ และ shared/)
```

`worker/` ไม่อยู่ใน type-check นี้ เพราะต้องใช้ type ของ Workers runtime ถ้าต้องการให้รัน `npx wrangler types` แล้วเพิ่ม `worker` เข้า `include` ของ tsconfig

## ปรับแต่ง

- **โจทย์:** แก้ `worker/rules.ts` (ทุกข้อเป็นโจทย์เกี่ยวกับไพ่เท่านั้น แต่ละข้อมีข้อความ `t` ที่คนรู้กฎเห็น และฟังก์ชัน `ok` ที่ระบบใช้ตรวจซ้ำ ต้องแก้ให้ตรงกันทั้งคู่)
- **สีไพ่:** แก้ `COLORS` ใน `src/lib/cards.ts` และตัวแปร `--c-green` `--c-purple` `--c-orange` `--c-white` ใน `src/app.css` (โต๊ะ 3D อ่านสีจากตัวแปรชุดเดียวกัน)
- **จำนวนไพ่และจำนวนคน:** ค่าคงที่ `MIN_HAND` `MAX_HAND` `MAX_PLAYERS` ใน `worker/index.ts`
