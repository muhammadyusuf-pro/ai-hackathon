"""
Explainable Historical Price & Potentially Misleading Discount Detector.

Core principle:
- Compares a retailer's advertised "previous (was) price" and current promotional price
  against the product's actual historical selling prices during a configurable reference
  window (default: 30 days preceding the promotion).
- IMPORTANT METHODOLOGY NOTE:
  The 30-day lookback window is a CONFIGURABLE analytical reference methodology inspired
  by international consumer-protection screening practices — it is NOT asserted as a
  confirmed Uzbek statutory rule. This engine NEVER automatically classifies a retailer
  as fraudulent; it produces transparent calculations, timestamps, and visual evidence
  to assist Competition Committee inspectors in making legally grounded decisions.
"""
from __future__ import annotations

from datetime import date, timedelta
from statistics import median
from typing import Any


def analyze_discount_authenticity(
    *,
    product_name: str,
    retailer_name: str,
    price_history: list[dict[str, Any]],  # [{"date": "YYYY-MM-DD", "price": float}, ...]
    promo_start_date: str,
    advertised_prev_price: float,
    current_promo_price: float,
    window_days: int = 30,
    pre_promo_spike_days: int = 7,
    currency: str = "UZS",
) -> dict[str, Any]:
    """
    Performs an explainable, evidence-based audit of a promotional discount.
    """
    window_days = max(7, min(180, int(window_days)))
    pre_promo_spike_days = max(1, min(window_days, int(pre_promo_spike_days)))
    promo_dt = date.fromisoformat(promo_start_date)
    window_start = promo_dt - timedelta(days=window_days)
    spike_start = promo_dt - timedelta(days=pre_promo_spike_days)

    parsed_hist = sorted(
        [
            {"date": str(pt["date"]), "dt": date.fromisoformat(str(pt["date"])), "price": float(pt["price"])}
            for pt in price_history
            if pt.get("price") is not None and float(pt["price"]) > 0
        ],
        key=lambda x: x["dt"],
    )

    # Observations strictly inside the N-day reference window BEFORE promotion start
    prior_window = [p for p in parsed_hist if window_start <= p["dt"] < promo_dt]
    if not prior_window:
        # Fall back to all pre-promo points if window is sparse
        prior_window = [p for p in parsed_hist if p["dt"] < promo_dt]
    if not prior_window:
        raise ValueError("Tarixiy narx kuzatuvlari yetarli emas (aksiya boshlanishidan oldingi sanalar kerak).")

    lowest_pt = min(prior_window, key=lambda x: x["price"])
    highest_pt = max(prior_window, key=lambda x: x["price"])
    lowest_prior_price = lowest_pt["price"]
    median_prior_price = float(median([p["price"] for p in prior_window]))

    # Baseline price before the short pre-promo spike window (days [window_start, spike_start))
    baseline_pts = [p for p in prior_window if p["dt"] < spike_start]
    pre_promo_pts = [p for p in prior_window if p["dt"] >= spike_start]
    baseline_price = float(median([p["price"] for p in baseline_pts])) if baseline_pts else lowest_prior_price

    # Detect suspicious price increases shortly before the promotion
    suspicious_spike_events: list[dict[str, Any]] = []
    max_pre_promo_spike_pct = 0.0
    spike_peak_pt = None
    for idx in range(1, len(prior_window)):
        prev_p = prior_window[idx - 1]
        cur_p = prior_window[idx]
        if cur_p["dt"] >= spike_start and prev_p["price"] > 0:
            step_pct = ((cur_p["price"] - prev_p["price"]) / prev_p["price"]) * 100.0
            vs_base_pct = ((cur_p["price"] - baseline_price) / baseline_price) * 100.0 if baseline_price > 0 else 0.0
            if step_pct >= 8.0 or vs_base_pct >= 10.0:
                days_before = (promo_dt - cur_p["dt"]).days
                suspicious_spike_events.append(
                    {
                        "date": cur_p["date"],
                        "days_before_promo": days_before,
                        "from_price": round(prev_p["price"], 2),
                        "to_price": round(cur_p["price"], 2),
                        "step_increase_pct": round(step_pct, 2),
                        "vs_baseline_pct": round(vs_base_pct, 2),
                    }
                )
                if vs_base_pct > max_pre_promo_spike_pct:
                    max_pre_promo_spike_pct = vs_base_pct
                    spike_peak_pt = cur_p

    # Also check if advertised previous price itself is inflated above historical baseline/low
    was_price_inflation_vs_low_pct = (
        ((advertised_prev_price - lowest_prior_price) / lowest_prior_price) * 100.0
        if lowest_prior_price > 0
        else 0.0
    )
    was_price_inflation_vs_base_pct = (
        ((advertised_prev_price - baseline_price) / baseline_price) * 100.0
        if baseline_price > 0
        else 0.0
    )

    # Core discount calculations
    advertised_discount_pct = (
        ((advertised_prev_price - current_promo_price) / advertised_prev_price) * 100.0
        if advertised_prev_price > 0
        else 0.0
    )
    evidence_based_discount_pct = (
        ((lowest_prior_price - current_promo_price) / lowest_prior_price) * 100.0
        if lowest_prior_price > 0
        else 0.0
    )
    discount_gap_pp = advertised_discount_pct - evidence_based_discount_pct

    # Evidence-based classification (NEVER auto-classifies retailer as "fraudulent")
    has_pre_promo_spike = len(suspicious_spike_events) > 0 or was_price_inflation_vs_base_pct >= 10.0
    if (
        discount_gap_pp >= 10.0
        or (was_price_inflation_vs_low_pct >= 10.0 and evidence_based_discount_pct <= 2.0)
        or (has_pre_promo_spike and discount_gap_pp >= 7.0)
    ):
        status = "potentially_misleading"
        status_label_en = "Potentially Misleading"
        status_label_uz = "Ehtimoliy chalg'ituvchi chegirma (Tekshiruv tavsiya etiladi)"
        severity = "high" if discount_gap_pp < 15.0 else "critical"
    elif discount_gap_pp >= 5.0 or was_price_inflation_vs_low_pct >= 6.0:
        status = "needs_verification"
        status_label_en = "Needs Inspector Verification"
        status_label_uz = "Qo'shimcha tekshiruv talab etiladi"
        severity = "medium"
    else:
        status = "evidence_supported"
        status_label_en = "Evidence-Supported Discount"
        status_label_uz = "Tarixiy dalillar bilan tasdiqlangan chegirma"
        severity = "low"

    # Build 4 clear inspector Q&A answers
    if has_pre_promo_spike and suspicious_spike_events:
        first_sp = suspicious_spike_events[0]
        q1_answer_uz = (
            f"Ha — aksiyadan {first_sp['days_before_promo']} kun oldin ({first_sp['date']}) narx "
            f"{first_sp['from_price']:,.0f} dan {first_sp['to_price']:,.0f} {currency} ga (+{first_sp['step_increase_pct']}%) "
            f"keskin oshirilgan; e'lon qilingan eski narx {window_days}-kunlik eng past narxdan +{was_price_inflation_vs_low_pct:.1f}% yuqori."
        )
    elif was_price_inflation_vs_low_pct >= 8.0:
        q1_answer_uz = (
            f"Ehtimol ha — reklama qilingan eski narx ({advertised_prev_price:,.0f} {currency}) "
            f"{window_days}-kunlik eng past narxdan ({lowest_prior_price:,.0f} {currency}) +{was_price_inflation_vs_low_pct:.1f}% baland."
        )
    else:
        q1_answer_uz = (
            f"Yo'q — aksiyadan oldingi {window_days} kun ichida sun'iy narx oshirilishi qayd etilmadi "
            f"(bazaviy narx: {baseline_price:,.0f} {currency})."
        )

    if status == "potentially_misleading":
        q2_answer_uz = (
            f"Dalillar reklama qilingan -{advertised_discount_pct:.1f}% chegirmani tasdiqlamaydi "
            f"(farq: +{discount_gap_pp:.1f} f.p.). Chegirma ehtimoliy chalg'ituvchi deb belgilandi — "
            f"yakuniy baho inspektor tekshiruvidan so'ng beriladi."
        )
    elif status == "needs_verification":
        q2_answer_uz = (
            f"Qisman tasdiqlangan — reklama va tarixiy chegirma o'rtasida {discount_gap_pp:.1f} f.p. farq bor; "
            f"sotuvchining narx siyosatini qo'shimcha tekshirish maqsadga muvofiq."
        )
    else:
        q2_answer_uz = (
            f"Ha — tarixiy {window_days}-kunlik eng past narxga nisbatan haqiqiy -{evidence_based_discount_pct:.1f}% "
            f"tejamkorlik tasdiqlandi."
        )

    q3_answer_uz = (
        f"Tarixiy {window_days}-kunlik eng past narx ({lowest_prior_price:,.0f} {currency}, {lowest_pt['date']}) "
        f"asosida haqiqiy chegirma: {evidence_based_discount_pct:+.1f}% "
        f"(tejamkorlik: {lowest_prior_price - current_promo_price:,.0f} {currency})."
    )

    q4_answer_uz = (
        f"{len(prior_window)} ta tarixiy kuzatuv ({window_start.isoformat()} – {promo_start_date}): "
        f"eng past narx {lowest_prior_price:,.0f} {currency} ({lowest_pt['date']}), "
        f"mediana {median_prior_price:,.0f} {currency}, eng yuqori {highest_pt['price']:,.0f} {currency} ({highest_pt['date']})."
    )

    # Chart series combining historical points + promotion point with reference lines
    chart_points = [
        {
            "date": p["date"],
            "price": round(p["price"], 2),
            "lowest_prior_ref": round(lowest_prior_price, 2),
            "advertised_prev_ref": round(advertised_prev_price, 2),
            "phase": (
                "promo"
                if p["dt"] >= promo_dt
                else ("pre_promo_spike" if p["dt"] >= spike_start and p["price"] > baseline_price * 1.08 else "normal")
            ),
        }
        for p in parsed_hist
        if p["dt"] >= window_start
    ]
    if not any(pt["date"] == promo_start_date for pt in chart_points):
        chart_points.append(
            {
                "date": promo_start_date,
                "price": round(current_promo_price, 2),
                "lowest_prior_ref": round(lowest_prior_price, 2),
                "advertised_prev_ref": round(advertised_prev_price, 2),
                "phase": "promo",
            }
        )
    chart_points.sort(key=lambda x: x["date"])

    return {
        "product_name": product_name,
        "retailer_name": retailer_name,
        "currency": currency,
        "promo_start_date": promo_start_date,
        "reference_window_days": window_days,
        "pre_promo_spike_window_days": pre_promo_spike_days,
        "status": status,
        "status_label_en": status_label_en,
        "status_label_uz": status_label_uz,
        "severity": severity,
        "metrics": {
            "advertised_prev_price": round(advertised_prev_price, 2),
            "current_promo_price": round(current_promo_price, 2),
            "lowest_prior_price": round(lowest_prior_price, 2),
            "lowest_prior_date": lowest_pt["date"],
            "median_prior_price": round(median_prior_price, 2),
            "baseline_price": round(baseline_price, 2),
            "advertised_discount_pct": round(advertised_discount_pct, 2),
            "evidence_based_discount_pct": round(evidence_based_discount_pct, 2),
            "discount_gap_pp": round(discount_gap_pp, 2),
            "was_price_inflation_vs_low_pct": round(was_price_inflation_vs_low_pct, 2),
            "max_pre_promo_spike_pct": round(max_pre_promo_spike_pct, 2),
        },
        "formulas": {
            "advertised_discount": f"({advertised_prev_price:,.0f} - {current_promo_price:,.0f}) / {advertised_prev_price:,.0f} × 100 = {advertised_discount_pct:.1f}%",
            "actual_discount": f"({lowest_prior_price:,.0f} - {current_promo_price:,.0f}) / {lowest_prior_price:,.0f} × 100 = {evidence_based_discount_pct:.1f}%",
            "discount_gap": f"{advertised_discount_pct:.1f}% - ({evidence_based_discount_pct:.1f}%) = {discount_gap_pp:+.1f} f.p.",
        },
        "suspicious_pre_promo_spikes": suspicious_spike_events,
        "inspector_qa": [
            {"question_uz": "1. Eski narx sun'iy ravishda oshirilganmi?", "answer_uz": q1_answer_uz, "flagged": has_pre_promo_spike},
            {"question_uz": "2. Reklama qilingan chegirma haqiqiymi?", "answer_uz": q2_answer_uz, "flagged": status != "evidence_supported"},
            {"question_uz": "3. Tarixiy dalillarga ko'ra haqiqiy chegirma qancha?", "answer_uz": q3_answer_uz, "flagged": evidence_based_discount_pct < advertised_discount_pct - 5.0},
            {"question_uz": "4. Qaysi tarixiy dalillar buni tasdiqlaydi?", "answer_uz": q4_answer_uz, "flagged": False},
        ],
        "methodology_note_uz": (
            f"Uslubiy eslatma: {window_days}-kunlik tahlil oynasi xalqaro amaliyotga asoslangan sozlanadigan "
            f"tahliliy metodologiya bo'lib, O'zbekiston qonunchiligining tasdiqlangan majburiy talabi sifatida "
            f"talqin qilinmaydi. Tizim sotuvchini avtomatik firibgar deb e'lon qilmaydi — barcha huquqiy xulosalar "
            f"dalillar asosida Qo'mita inspektori tomonidan qabul qilinadi."
        ),
        "chart_series": chart_points,
    }


def get_committee_discount_audit_cases(window_days: int = 30) -> dict[str, Any]:
    """
    Returns realistic synthetic demonstration audit cases covering:
      1. Classic Fake 20% Discount (Laptop $800 -> $1,000 before promo -> $800 "20% OFF")
      2. Inflated Staple Promotion (Sunflower Oil 5L 92,000 -> 115,000 -> 88,000 "-23.5% OFF", actual 4.3%)
      3. Genuine Control Promotion (Rice 5kg 95,000 stable -> 80,750 "-15% OFF", actual 15.0%)
    """
    promo_dt = date.today()
    promo_iso = promo_dt.isoformat()

    def _build_series(base_vals: list[tuple[int, float]]) -> list[dict[str, Any]]:
        # base_vals: list of (days_ago, price)
        return [
            {"date": (promo_dt - timedelta(days=d_ago)).isoformat(), "price": p}
            for d_ago, p in sorted(base_vals, key=lambda x: -x[0])
        ]

    # Case 1: Classic Laptop $800 -> $1,000 (4 days pre-promo) -> $800 advertised as 20% OFF
    laptop_hist = _build_series(
        [(d, 800.0) for d in range(35, 4, -2)]
        + [(4, 1000.0), (3, 1000.0), (2, 1000.0), (1, 1000.0), (0, 800.0)]
    )
    case_laptop = analyze_discount_authenticity(
        product_name="Noutbuk ProBook 15 (Demo misol)",
        retailer_name='"TexnoBozor Elektroniks" MChJ',
        price_history=laptop_hist,
        promo_start_date=promo_iso,
        advertised_prev_price=1000.0,
        current_promo_price=800.0,
        window_days=window_days,
        currency="USD",
    )
    case_laptop["case_id"] = "DISC-2026-LAPTOP"

    # Case 2: Staple Food — Sunflower Oil 5L (UZS) artificially inflated 5 days before promo
    oil_hist = _build_series(
        [(d, 92000.0 if d % 4 else 93000.0) for d in range(34, 5, -2)]
        + [(5, 115000.0), (3, 115000.0), (1, 115000.0), (0, 88000.0)]
    )
    case_oil = analyze_discount_authenticity(
        product_name="Kungaboqar yog'i (5 litr)",
        retailer_name='"Chilonzor Mega Savdo" MChJ',
        price_history=oil_hist,
        promo_start_date=promo_iso,
        advertised_prev_price=115000.0,
        current_promo_price=88000.0,
        window_days=window_days,
        currency="UZS",
    )
    case_oil["case_id"] = "DISC-2026-OIL5L"

    # Case 3: Genuine Discount Control Case (proves zero false positives on honest retailers)
    rice_hist = _build_series(
        [(d, 95000.0) for d in range(34, 0, -2)]
        + [(0, 80750.0)]
    )
    case_rice = analyze_discount_authenticity(
        product_name="Lazer guruch (5 kg)",
        retailer_name='"Adolat Savdo Plus" MChJ (Nazorat)',
        price_history=rice_hist,
        promo_start_date=promo_iso,
        advertised_prev_price=95000.0,
        current_promo_price=80750.0,
        window_days=window_days,
        currency="UZS",
    )
    case_rice["case_id"] = "DISC-2026-RICE-GENUINE"

    cases = [case_laptop, case_oil, case_rice]
    flagged_count = sum(1 for c in cases if c["status"] == "potentially_misleading")
    return {
        "reference_window_days": window_days,
        "total_audited": len(cases),
        "potentially_misleading_count": flagged_count,
        "cases": cases,
    }
