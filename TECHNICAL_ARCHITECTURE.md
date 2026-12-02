# Mizan AI — Technical Implementation & Algorithms Guide

> **Competition & Consumer Protection AI Challenge 2026 (Tashkent, Uzbekistan)**  
> Complete architecture, mathematical models, AI/privacy pipelines, and judge Q&A reference for **Mizan AI**.

---

## 1. System Architecture & Cross-Role Data Flow

- **Backend:** **FastAPI + SQLAlchemy + SQLite** (`backend/mizan.db`) in `backend/app/main.py`.
  - **13 relational ORM tables** in `backend/app/models.py`: `regions`, `products`, `regional_prices`, `stores`, `store_prices`, `price_change_events`, `users`, `complaints`, `complaint_messages`, `reward_transactions`, `search_events`, `shortage_alerts`, `notifications`.
  - **Deterministic synthetic seed** in `backend/app/seed.py`:
    - `14` regions × `8` products × `12` months = `1,344` regional average prices (including a `+10.6%` milk spike in Samarkand)
    - `30` strictly fictional Tashkent stores (`10` in Chilonzor within ~2 km of `41.2856, 69.2036`, zero real chain names)
    - `200` historical complaints (`12` at `"Namuna Market" MChJ` in the last 30 days)
    - `100` daily price-change events (including a 5-store retail sugar collusion cluster)
- **Frontend:** **React 18 + Vite + Tailwind CSS** (Light/Dark themes, custom balance-scale SVG logo, smooth animations, mobile-first), **Leaflet + OpenStreetMap** for interactive maps and routes, and **Recharts** for charts — unified under a top role switcher in `frontend/src/App.jsx`.
- **Live State Across All Three Roles:**
  - Consumer submits a complaint (with receipt proof + photos/voice) → stored in SQLite → appears immediately in the **Store Owner's** private 3-day anonymous chat inbox.
  - If the store and consumer agree and the consumer cancels → status becomes `cancelled_by_agreement`, nothing reaches the government, and store rating is preserved.
  - If unresolved after 3 days (or repeat offence `10+/30d` / expired food safety hazard) → escalates to the **Committee Inspector / Business Ombudsman** (`X-API-Key` protected via `backend/app/auth.py`).
  - Store Owner price changes (**Apply / Apply all**) and near-expiry discounts immediately update SQLite and reflect live in the Consumer app.

---

## 2. Core Algorithms & Mathematical Models

### 2.1 DBSCAN (Density-Based Spatial Clustering) — Retail Collusion Detection
- **Code:** `_dbscan_1d()` and `detect_collusion_clusters()` in `backend/app/services/analytics.py`
- **Why DBSCAN instead of K-Means?**
  1. **No fixed `K` required:** Normal market days have `0` cartels; collusion days may have `1` or more. K-Means always forces points into `K` clusters, creating false positives.
  2. **Automatic noise filtering (`label = -1`):** Independent stores adjusting prices by random amounts are discarded as noise.
  3. **Detects synchronized percentage jumps:** Events with `pct_change >= 5%` are grouped by `(product_code, event_date)` and clustered with `eps = 1.5%`, `min_pts = 4`. A cluster triggers only when at least 4 stores raise the same product's price on the same day within ±1.5% of each other (e.g., 5 seeded stores raising sugar by `+9.4%..+10.9%`).
- **Implementation:** Pure Python implementation of Ester et al. DBSCAN region-query expansion (zero native C-extension install risk).

---

### 2.2 Isolation Forest — Regional Price Anomaly Scoring (14 Regions)
- **Code:** `_isolation_forest_scores()` in `backend/app/services/analytics.py`
- **Why Isolation Forest?**
  - Fixed price thresholds fail across Uzbekistan because regional baselines differ (e.g., Tashkent vs. Surxondaryo) and inflation shifts baselines over time.
  - **Isolation Forest** detects multivariate outliers without assuming normal distributions. Each of the 14 regions is represented as a 3D feature vector:
    `[max_product_30d_jump, mean_30d_jump, cartel_signal_intensity]`, z-score normalized across regions.
- **How it works:**
  - Builds a deterministic ensemble of **60 random binary isolation trees** (`max_depth = ceil(log2(14))`).
  - Anomalous regions (such as Samarkand with its milk spike + wholesale sugar cartel) are isolated in **fewer random splits** (shorter average path length $E[h(x)]$).
  - Standard Liu et al. anomaly score:
    $$s(x, n) = 2^{-\frac{E[h(x)]}{c(n)}}, \quad c(n) = 2\left(\ln(n-1) + \gamma\right) - \frac{2(n-1)}{n}$$
  - Scores `>= 0.75` highlight red on the Committee's 14-region schematic tile map (`InspectorAnalytics.jsx`), with click-to-drill-down per region.

---

### 2.3 Wholesale Cartel & Collective Dominance Detection (Samarkand Sugar Case)
- **Code:** `build_samarkand_sugar_cartel()` in `backend/app/services/analytics.py`
- **Why include a Control Seller?**
  - Parallel price increases alone can be caused by a legitimate supply or tariff shock.
  - We contrast **4 Samarkand sugar wholesalers** (**86%** combined market share, **0.98** price correlation, synchronized **+18%** jump on the exact same day) directly next to an independent **Control Seller** (`"Halol Ulgurji Samarqand" XK`, **14%** share, only **+1.2%** change).
  - The stark visual divergence on the 14-day multi-line chart rules out a uniform cost shock and flags both **horizontal cartel coordination** and **collective market dominance (>50% statutory threshold)**.

---

### 2.4 Daily Laspeyres Consumer Price Index (CPI) + Top Contributors
- **Code:** `compute_daily_laspeyres()` in `backend/app/services/analytics.py`
- **Why Laspeyres?**
  - Official statistical agencies (including Uzbekistan's Statistics Committee / `narx.stat.uz`) use the **Laspeyres index** because it measures pure price inflation on a **fixed representative household basket** $q_{i,0}$ (`milk: 12L`, `bread: 25 pcs`, `sugar: 4kg`, `beef: 3.5kg`, `eggs: 30 pcs`, `oil: 3L`, `flour: 8kg`, `rice: 5kg`):
    $$I_t = 100 \times \frac{\sum_i p_{i,t} \cdot q_{i,0}}{\sum_i p_{i,0} \cdot q_{i,0}}$$
  - Exact additive index-point contribution of each product:
    $$\Delta I_i = 100 \times \frac{(p_{i,t} - p_{i,0}) \cdot q_{i,0}}{\sum_j p_{j,0} \cdot q_{j,0}}$$
  - Shows regulators both the 30-day daily CPI curve and **which exact staples** contributed the most index points.

---

### 2.5 Constant Price Elasticity of Demand ($E = -6$) & Fair-Price Simulator
- **Code:** `get_store_pricing_intelligence()` in `backend/app/routers/store_owner.py` and live slider in `frontend/src/pages/store/StorePricingPanel.jsx`
- **Why Elasticity $E = -6$?**
  - When Mizan AI makes nearby retail prices transparent on a map, local grocery demand becomes highly price-elastic: small unjustified markups push consumers to walk to a nearby honest competitor.
- **Economic Model:**
  - Projected daily unit volume:
    $$Q(P) = Q_0 \cdot \left(\frac{P}{P_{\text{market}}}\right)^{-6}$$
  - Daily revenue: $R(P) = P \cdot Q(P)$
  - Daily net profit: $\Pi(P) = (P - C) \cdot Q(P)$, where wholesale cost $C \approx 0.80 \cdot P_{\text{market}}$
  - Profit-maximizing **Best Fair Price** (Lerner Index condition $\frac{P^* - C}{P^*} = \frac{1}{|E|}$):
    $$P^* = C \cdot \frac{|E|}{|E| - 1} = C \cdot \frac{6}{5} = 1.20 \cdot C$$
- **UI:** Displayed on a **green / amber / red color-zoned slider** with live nearby competitor markers and one-click **Apply** / **Apply all** persistence.

---

### 2.6 Haversine Geolocation Distance & Multi-Product Basket Comparison
- **Code:** `_haversine_km()` and `get_nearby_stores()` in `backend/app/routers/consumer.py`
- **How it works:**
  - Computes great-circle distance (km) from the user's browser GPS (or Chilonzor fallback `41.2856, 69.2036`) to nearby stores.
  - Accepts arbitrary multi-product baskets (`products=milk:1,bread:2,eggs:1`), sums each store's total basket cost, filters by **rating (`min_rating`)**, **distance (`radius_km`)**, and **active discounts (`discounts_only`)**, and sorts **ascending by least total basket price (`total_asc`)** by default.
  - Every store card provides a route-drawing map button with a **Yandex Maps / Google Maps** chooser modal.

---

### 2.7 3-Day Mediation State Machine, Complaint-Based Rating & Trust Weighting
- **Code:** `backend/app/services/escalation.py` and `backend/app/routers/inspector.py`
- **Complaint-Based Store Rating:**
  $$\text{Rating} = \max(10,\; 100 - 3 \times \text{active\_complaints}_{30d})$$
  - Stores rated `>= 80` earn the **"Halol narx"** badge and qualify for purchase cashback.
  - Complaints resolved by mutual agreement (`cancelled_by_agreement`) or closed as unfounded (`closed_unfounded`) do **not** penalize the store's rating.
- **3-Day Private Mediation & Escalation Triggers:**
  1. Every complaint goes privately to the store host first with a **3-day (72h) anonymous chat**.
  2. If the parties agree and the consumer cancels (`cancelled_by_agreement`), nothing is sent to the government.
  3. Escalation to **Committee / Business Ombudsman** happens only if:
     - **(a)** 3 days pass without agreement (`sla_timeout_3d`),
     - **(b)** Repeat offence: `10+` active complaints in 30 days (`repeat_offence_30d`), or
     - **(c)** Food safety hazard: expired food (`safety_expired_food`).
- **Anti-Abuse Inspector Queue Priority:**
  $$\text{Priority} = \text{AI\_Risk\_Score} \times \left(0.5 + 0.5 \cdot \frac{\text{User\_Trust\_Score}}{100}\right)$$
  - Closing a case as `closed_unfounded` deducts `-15` from the complainant's `trust_score`, lowering the ranking of future bad-faith reports.

---

## 3. AI & Privacy Pipelines

| Capability | Implementation | File |
|---|---|---|
| **Vision LLM Photo Check** | Configurable `AI_PROVIDER=mock\|openai\|gemini` (GPT-4o-mini / Gemini 2.0 Flash) returning strict JSON `{discount_status, expiry_status, findings, risk_score, summary_uz, reply_uz}` with deterministic offline fallback (`risk_score: 87` on demo scenario). | `backend/app/services/ai_vision.py` |
| **Uzbek Voice STT & TTS** | Browser `MediaRecorder` → OpenAI Whisper (`language="uz"`) or mock STT; **raw audio is unconditionally deleted** inside `finally: os.unlink(tmp_path)`. AI replies aloud via Web Speech API TTS (`speakUzbek`). | `backend/app/services/ai_voice.py`, `frontend/src/components/VoiceRecorder.jsx` |
| **Photo Privacy & Anonymity** | Re-encodes uploaded images with Pillow (strips all EXIF/GPS camera metadata) and blurs upper-frame skin-tone face clusters (`GaussianBlur(radius=18)`). Store Owner endpoints never return `user_id`, name, or phone — only `"Anonim iste'molchi"`. | `backend/app/services/privacy.py`, `backend/app/routers/store_owner.py` |

---

## 4. Government & Open-Data Integration Readiness

- **Soliq Fiscal Receipt QR Mock:** `POST /api/integrations/soliq/verify-receipt` verifies paid amount, store LLC, and STIR (`backend/app/services/integrations.py`).
- **Digital Product Marking Mock:** `POST /api/integrations/marking/verify-product` checks batch authenticity and expiry date.
- **`my.gov.uz` (OneID) Gate (Concept):** Pre-complaint sign-in gate in `ComplaintForm.jsx` demonstrating how real identity prevents fake reports while keeping consumers anonymous in store chats.
- **`narx.stat.uz` Inspired Open Data:** Regional min/avg/max spreads, cheapest verified store/market location per product across all **14 regions** (`GET /api/consumer/regional-cheapest`), and 1-click **CSV Export** (`GET /api/inspector/analytics/export-csv`).

---

## 5. Anticipated Judge Q&A Cheat Sheet

- ***"Why doesn't AI automatically fine or penalize stores?"***  
  Under Uzbekistan's administrative law, penalties require human legal review and due process. Mizan AI structures evidence and prioritizes repeat/high-risk violations; the Inspector makes every decision.
- ***"Why don't consumers get points for filing complaints?"***  
  Rewarding complaints creates bounty-hunting and fraudulent reports that drive honest merchants off the platform. Cashback is funded **only** by verified purchases at **"Halol narx" (80+)** stores as a marketing incentive.
- ***"Won't small honest shops get punished for accidental shelf-tag mistakes?"***  
  No — every complaint goes privately to the store first with a **3-day anonymous mediation chat**. If they resolve it and the shopper cancels, nothing is reported to the government and the store's rating is unaffected.
- ***"Could supplier shortage alerts or demand insights facilitate collusion?"***  
  No — supplier shortage alerts and store demand insights strictly share **regional demand/shortage volume signals only, never prices**.
