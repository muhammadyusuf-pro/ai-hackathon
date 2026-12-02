# Mizan AI — Competition & Consumer Protection AI Challenge 2026 (Tashkent)

**Mizan AI** is a full-stack civic-tech demo platform built for the **Committee for the Development of Competition and Protection of Consumer Rights of Uzbekistan**.

> **Demo Notice:** All store names, LLC names, tax IDs (STIR), prices, and complaints are **100% synthetic**. No real retail chains are used.

---

## Core Design Principles

1. **Reward honest buying, never fault-finding:** Cashback points are earned **only** by scanning verified purchase receipts at **"Halol narx" (80+ rating)** stores (funded as store marketing). Filing complaints **never** earns points, preventing bounty-hunting abuse.
2. **Store-first private resolution:** Complaints go privately to the store first with a **24-hour SLA**. Only unresolved (24h+), repeat-offence (10+ in 30 days), or food-safety (expired goods) cases escalate to the Committee Inspector.
3. **Human-in-the-loop legal authority:** AI analyzes photos/voice and computes a risk score (0–100), but **never** decides or applies penalties — every decision belongs to the Inspector under the law.
4. **Anti-collusion by design:** Store owners see **only** local search demand & stock alerts (never competitor prices or price recommendations). Supplier shortage alerts share **only** demand/shortage signals (never prices).
5. **Privacy by default:** Faces in uploaded photos are blurred, voice audio is deleted immediately after transcription, and complainant identity is never revealed to stores.

---

## Quick Start (One Command)

### Option A — Windows Local (No Docker Required)
```powershell
.\run.ps1
```
Then open **http://localhost:5173** (API docs: **http://127.0.0.1:8000/docs**).

### Option B — Docker Compose
```bash
docker-compose up --build
```
Or via Makefile:
```bash
make up
```

### AI Provider Configuration (`backend/.env`)
Copy `backend/.env.example` to `backend/.env`.
- Default `AI_PROVIDER=mock` works **100% offline** with deterministic vision & Uzbek voice fallbacks.
- Set `AI_PROVIDER=openai` + `OPENAI_API_KEY=...` (uses GPT-4o-mini Vision + Whisper Uzbek STT) or `AI_PROVIDER=gemini` + `GEMINI_API_KEY=...`.
- Inspector endpoints require header `X-API-Key: mizan-committee-2026-demo` (injected automatically by the Inspector UI).

---

## 3-Minute Live Demo Script (7 Steps)

Before starting, you can click **"Demo holatini tiklash"** in the top dark ribbon at any time to reset the database to a clean seeded state.

### Step 1 — Regional Prices & Nearby Stores (~25s)
1. Stay on the **Iste'molchi** role (`Dilnoza • Chilonzor`), **Narxlar va do'konlar** tab.
2. Notice **Sut (Milk)** is selected:
   - Point out the **14-region Uzbekistan schematic tile map** — highlight **Samarqand (+10.4%)** glowing in red.
   - Scroll to **2 km radiusdagi do'konlar** (10 fictional stores in Chilonzor on Leaflet/OSM map).
3. Spot **Namuna Market** showing **-15%** on milk. Click **"Olib borish"** — the route line draws on the map with direct **Google Maps / Yandex Maps** buttons.

### Step 2 & 3 — Photo + Uzbek Voice Complaint & AI Analysis (~35s)
1. Click **"Shikoyat"** on Namuna Market (or open the **Murojaat yuborish** tab).
2. Click **"1-bosish: Dilnoza demo ssenariysi"** (or record live Uzbek voice with **Ovoz yozish** + attach photos). Notice the privacy guarantees (face blur, audio deleted after STT, identity hidden from store).
3. Click **"Murojaatni yuborish"**.
4. The AI immediately replies in Uzbek **text + voice (TTS)** (*"Murojaatingiz qabul qilindi, dalillar tekshirilmoqda..."*), identifies **"Namuna Market" MChJ (STIR: 309100001)**, flags `discount_status: missing` & `expiry_status: expired` (3 days ago), assigns **Risk Score 87**, and confirms **0 points awarded**.

### Step 4 — Store Owner Private Inbox & Expiry Assistant (~35s)
1. Switch top role to **Do'kon egasi (`"Namuna Market" MChJ`)**.
2. In **Maxfiy murojaatlar**, show the new complaint with the **24h countdown**, blurred photos, AI findings, and `"Anonim iste'molchi"` (Dilnoza's identity is hidden).
3. Click **"Hal qilindi (rasm biriktirish)"** OR **"Demo: 24 soat o'tganini simulyatsiya qilish"** to show the SLA workflow.
4. *(Bonus 10s)* Click **Yaroqlilik yordamchisi** → put **Yogurt 400g** on **-40% discount** → mention it immediately moves to the Consumer's *Muddati yaqin* feed! Glance at **Talab tahlili** to show *Sutga talab +18%* with zero competitor prices.

### Step 5 — Committee Inspector Case Review (~35s)
1. Switch top role to **Qo'mita inspektori** (`X-API-Key` protected).
2. Point out the **Legal Disclaimer Banner** (*AI never decides or fines*).
3. Select the top escalated case for **"Namuna Market" MChJ** — show the **Evidence Package**, **30-day complaint history chart (13 complaints)**, and escalation badges (*Takroriy buzilish 10+*, *Oziq-ovqat xavfsizligi*).
4. Click **"Tekshiruv tayinlash"** (Schedule inspection).

### Step 6 — Market Analytics, DBSCAN Collusion & Shortage Alert (~30s)
1. Open **Bozor analitikasi & Kartel**:
   - Point to the **DBSCAN Collusion Signal**: 5 fictional stores raised **Sugar** by **+9.4%..+10.9%** on the exact same day.
   - Point to the **14×8 Region × Product Heatmap** and **Hududiy tanqislik signallari** showing **Samarqand viloyatida sut +10.4%**.
2. Click **"Ta'minotchilarga tanqislik xabari yuborish"** — highlight that **only demand/shortage info is sent, never prices**.
3. *(Optional)* Show **Soliq & Markirovka (Mock)** tab for integration-ready government endpoints.

### Step 7 — Honest Price Cashback Reward (~20s)
1. Switch back to **Iste'molchi** → **Hamyon (Keshbek)**.
2. Click **"Demo QR: Halol Savdo (Halol narx 94)"** — verified via mock Soliq API → Dilnoza earns cashback points instantly!
3. *(Optional contrast)* Click **"Demo QR: Namuna Market (reyting 62)"** to show low-rated stores do **not** qualify for Honest Price cashback.
