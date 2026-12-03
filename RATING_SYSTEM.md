# Mizan AI — Store Rating & Restoration System

> Complete specification of how store ratings are calculated, penalized, protected against abuse, and steadily restored over time in **Mizan AI**.

---

## 1. Core Philosophy

A fair consumer-protection rating must do **three things at once**:
1. **Protect honest merchants from accidental mistakes:** A store's rating should **not** drop the instant a complaint arrives. Stores get a **3-day (72-hour) private mediation window** to fix the issue and reach agreement with the anonymous consumer.
2. **Hold repeat or unresponsive violators accountable:** Only complaints that remain unresolved after 3 days and escalate to the **Competition Committee / Business Ombudsman** reduce the store's rating.
3. **Give reformed stores a clear, un-gameable path to recovery:** A store that fixes its operations and runs complaint-free sees its rating **steadily climb back** toward `100` (and recover its **"Adolatli narx" (80+)** badge & cashback eligibility) via smooth **30-day time-decay** plus a **7-day clean-streak bonus**.

---

## 2. Which Complaints Affect Rating (and Which Do Not)

| Complaint Status | Meaning | Rating Penalty |
|---|---|---|
| `open_store` | Within the **3-day private mediation window** | **0** (grace period) |
| `resolved_by_store` | Store resolved the complaint within 3 days | **0** |
| `cancelled_by_agreement` | Consumer & store agreed in anonymous chat and consumer cancelled | **0** |
| `closed_unfounded` | Committee Inspector closed the case as unfounded *(complainant trust `-15`)* | **0** |
| `escalated` | Unresolved after 3 days → escalated to Committee / Business Ombudsman | **Active penalty** |
| `warning_sent` | Inspector issued an official warning | **Active penalty** |
| `inspection_scheduled` | Inspector scheduled a formal inspection | **Active penalty** |

---

## 3. Exact Mathematical Formula

Every store starts at a base rating of **100** (clamped between **10** and **100**):

$$\text{Rating} = \text{round}\Big(\text{clamp}\big(100 - P_{\text{decayed}} + B_{\text{streak}},\; 10,\; 100\big)\Big)$$

### Part A — 30-Day Linear Penalty Time-Decay ($P_{\text{decayed}}$)
Instead of each Committee-escalated complaint costing a flat `-3` for 30 days and then disappearing abruptly on day 31, each case's penalty starts at **`-3.0` points on day 0** and **fades linearly to `0.0` over 30 days**:

$$\text{penalty}(d) = 3.0 \times \max\left(0,\; 1 - \frac{d}{30}\right)$$

$$P_{\text{decayed}} = \sum_{i \in \text{CommitteeCases}_{30d}} \text{penalty}(d_i)$$

Where $d_i$ is the age (in days) of escalated complaint $i$.

| Days Since Escalation ($d$) | Remaining Penalty | Recovery vs. Day 0 |
|---|---|---|
| Day 0 *(just escalated)* | `-3.00` pts | `0%` |
| Day 7 *(1 clean week)* | `-2.30` pts | `+23%` recovered |
| Day 15 *(2 weeks)* | `-1.50` pts | `+50%` recovered |
| Day 21 *(3 weeks)* | `-0.90` pts | `+70%` recovered |
| Day 30+ | `0.00` pts | `100%` cleared |

### Part B — Clean-Streak Recovery Bonus ($B_{\text{streak}}$)
Let `clean_days_streak` be the number of consecutive complaint-free days since the store's **most recent Committee-escalated complaint** (capped at `30`, or `30` if no Committee cases in the last 30 days).

| Consecutive Clean Days (`clean_days_streak`) | Recovery Bonus ($B_{\text{streak}}$) |
|---|---|
| `0 – 6` days | `+0` pts |
| `7 – 13` days *(1 clean week)* | **`+2` pts** |
| `14 – 20` days *(2 clean weeks)* | **`+4` pts** |
| `21 – 27` days *(3 clean weeks)* | **`+6` pts** |
| `28 – 29` days *(4 clean weeks)* | **`+8` pts** |
| `30+` days *(1 clean month)* | **`+10` pts** |

- **Reset rule:** If a new complaint escalates to the Committee (`d = 0`), `clean_days_streak` immediately resets to **`0`** and $B_{\text{streak}}$ drops back to **`0`**.
- **Cap rule:** Final rating never exceeds **`100`** (`B_streak` only restores lost points; it cannot inflate a store above 100).

---

## 4. Worked Demo Example (`"Namuna Market" MChJ`)

1. **Initial Seeded State:**
   - Namuna Market has **10 Committee-escalated cases** spread across the past `2–14` days plus `1` open 3-day mediation case (`0` penalty) and `1` privately resolved case (`0` penalty).
   - Decayed penalty: `P_decayed ≈ 22.9` pts; `clean_days_streak = 2` days (`B_streak = +0`).
   - **Initial Rating:** `round(100 - 22.9 + 0) = 77 / 100` *(below the 80+ "Adolatli narx" threshold)*.
2. **New Complaint Arrives (`open_store`):**
   - Enters the 3-day anonymous mediation chat.
   - **Rating stays `77 / 100`** (`0` drop).
3. **If Store Does NOT Resolve After 3 Days (`escalated`):**
   - New case adds `-3.0` pts (`d = 0`) and resets `clean_days_streak` to `0`.
   - **Rating drops `77 → 74 / 100`**.
4. **If Store Operates Cleanly for +7 Days *(Demo Button: `Demo: +7 shikoyatsiz kun`)*:**
   - Every past complaint ages by `+7` days (`P_decayed` drops from `22.9 → 15.9`, recovering `+7.0` pts).
   - `clean_days_streak` advances `2 → 9` days, unlocking the **`+2` pt 7-day clean-streak bonus**.
   - **Rating climbs `77 → 86 / 100`** → crosses `80+` and **restores the `"Adolatli narx"` badge** and Consumer Cashback eligibility!
5. **After 30 Consecutive Clean Days:**
   - All prior 30-day penalties decay to `0.0` and `B_streak = +10` → **Rating fully restored to `100 / 100`**.

---

## 5. Anti-Gaming Safeguards

- **No points for filing complaints:** Consumers earn cashback points **only** on verified Soliq purchases at `"Adolatli narx" (80+)` stores — never for submitting complaints.
- **No rating boost for cancelled complaints:** Cancelled-by-agreement complaints simply incur `0` penalty; they do **not** award bonus points, preventing bad actors from filing fake self-complaints to farm rating.
- **Unfounded complaint penalty on user:** If an inspector marks a complaint `closed_unfounded`, the store's rating suffers `0` penalty and the complainant's `trust_score` drops by `-15`, lowering their future queue priority.
- **Time-only recovery:** Because recovery depends strictly on consecutive real calendar days without Committee escalations, stores can only restore their score through genuinely compliant operations.

---

## 6. Code & API Reference

| Component | Location |
|---|---|
| Core decay + clean-streak engine | `backend/app/services/escalation.py` (`get_store_rating_breakdown`, `recalculate_store_rating`, `sync_overdue_complaints`) |
| Store dashboard KPIs & recovery payload | `GET /api/store/{store_id}/dashboard` in `backend/app/routers/store_owner.py` |
| Demo +7 clean-days simulator endpoint | `POST /api/store/{store_id}/rating/simulate-clean-days` in `backend/app/routers/store_owner.py` |
| Store Owner recovery progress bar & demo button | `frontend/src/pages/store/StoreOwnerShell.jsx` |
| Automated verification test | `backend/test_smoke.py` |
