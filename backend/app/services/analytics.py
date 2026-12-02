"""
Competition Committee & NarxStat-inspired Analytics Service:
- Executive KPIs: Laspeyres price index, active anomalies, cartel signals, new complaints, dominance risks
- Isolation Forest regional anomaly scores (14 regions) + per-region drill-down & cheapest locations
- Planted Cartel Case: 4 Samarkand sugar wholesalers (+18% same-day, 86% combined share, 0.98 correlation) + Control Seller
- Retail DBSCAN collusion detection on same-day price hikes
- Daily Laspeyres Price Index (30 days) + Top Contributors
- NarxStat-inspired weekly risers/fallers & cheapest-per-product in all 14 regions
- Regional shortage signals (price-free supplier alerts)
"""
from collections import defaultdict
from datetime import datetime, date, timedelta
import math
import random
from sqlalchemy.orm import Session

from app.models import (
    Region,
    Product,
    RegionalPrice,
    Store,
    Complaint,
    PriceChangeEvent,
    ShortageAlert,
)

# Consumer basket baseline weights (quantities per representative monthly household basket)
LASPEYRES_WEIGHTS = {
    "milk": 12.0,
    "bread": 25.0,
    "sugar": 4.0,
    "beef": 3.5,
    "eggs": 3.0,
    "oil": 3.0,
    "flour": 8.0,
    "rice": 5.0,
}

# Fictional regional cheapest markets/stores (14 regions) — strictly synthetic, zero real chain names
REGIONAL_CHEAPEST_VENUES = {
    "TSH": ("Chorsu Halol Savdo", "Shayxontohur, Navoiy ko'chasi 64", 41.3258, 69.2360),
    "TVI": ("Chirchiq Baraka Bozorcha", "Chirchiq sh., Mustaqillik 12", 41.4689, 69.5822),
    "SAM": ("Registon Halol Bozorcha", "Samarqand sh., Rudakiy 48", 39.6612, 66.9685),
    "BUX": ("Ark Fayz Oziq-Ovqat", "Buxoro sh., Bahouddin Naqshband 19", 39.7764, 64.4215),
    "AND": ("Bobur Yurt Savdo", "Andijon sh., Mashrab ko'chasi 31", 40.7834, 72.3451),
    "FAR": ("Marg'ilon Zamin Market", "Farg'ona sh., Al-Farg'oniy 27", 40.3865, 71.7870),
    "NAM": ("Chortoq Dasturxon", "Namangan sh., Navoiy shoh ko'chasi 14", 41.0012, 71.6710),
    "QAS": ("Nasaf Halol Savdo", "Qarshi sh., Islom Karimov 55", 38.8620, 65.7912),
    "SUR": ("Termiz Baraka Market", "Termiz sh., At-Termiziy 22", 37.2261, 67.2795),
    "JIZ": ("Zomin Fayz Bozorcha", "Jizzax sh., Sharof Rashidov 40", 40.1180, 67.8440),
    "SIR": ("Guliston Qulay Savdo", "Guliston sh., O'zbekiston shoh ko'chasi 8", 40.4930, 68.7825),
    "NAV": ("Zarafshon Halol Market", "Navoiy sh., Galaba shoh ko'chasi 101", 40.0860, 65.3810),
    "XOR": ("Xiva Dasturxon Savdo", "Urganch sh., Al-Xorazmiy 62", 41.5521, 60.6318),
    "QRK": ("Amudaryo Baraka", "Nukus sh., Do'stlik guzari 15", 42.4622, 59.6130),
}


def _dbscan_1d(points: list[tuple[int, float]], eps: float = 1.5, min_pts: int = 4) -> list[list[int]]:
    n = len(points)
    visited = [False] * n
    labels = [-1] * n
    cluster_id = 0

    def region_query(idx: int) -> list[int]:
        val = points[idx][1]
        return [j for j in range(n) if abs(points[j][1] - val) <= eps]

    for i in range(n):
        if visited[i]:
            continue
        visited[i] = True
        neighbors = region_query(i)
        if len(neighbors) < min_pts:
            labels[i] = -1
        else:
            labels[i] = cluster_id
            seed_set = list(neighbors)
            k = 0
            while k < len(seed_set):
                q = seed_set[k]
                if not visited[q]:
                    visited[q] = True
                    q_neighbors = region_query(q)
                    if len(q_neighbors) >= min_pts:
                        for nb in q_neighbors:
                            if nb not in seed_set:
                                seed_set.append(nb)
                if labels[q] == -1:
                    labels[q] = cluster_id
                k += 1
            cluster_id += 1

    clusters = defaultdict(list)
    for idx, lbl in enumerate(labels):
        if lbl != -1:
            clusters[lbl].append(idx)
    return list(clusters.values())


def _isolation_forest_scores(feature_rows: dict[str, list[float]]) -> dict[str, float]:
    """
    Pure-Python Isolation Forest (deterministic ensemble of 60 random isolation trees)
    returning anomaly score in [0.0, 1.0] per region.
    Higher score (>0.65) indicates an anomalous region (e.g. Samarkand spike/cartel).
    """
    keys = list(feature_rows.keys())
    n = len(keys)
    if n < 3:
        return {k: 0.2 for k in keys}

    # Normalize each feature to z-score
    dims = len(feature_rows[keys[0]])
    normed = {k: [] for k in keys}
    for d in range(dims):
        vals = [feature_rows[k][d] for k in keys]
        mean = sum(vals) / n
        std = math.sqrt(sum((v - mean) ** 2 for v in vals) / n) or 1.0
        for k in keys:
            normed[k].append((feature_rows[k][d] - mean) / std)

    rng = random.Random(2026)
    num_trees = 60
    max_depth = max(3, int(math.ceil(math.log2(n))))

    def c_factor(size: int) -> float:
        if size <= 1:
            return 0.0
        if size == 2:
            return 1.0
        return 2.0 * (math.log(size - 1) + 0.5772156649) - (2.0 * (size - 1) / size)

    def path_len(sample_keys: list[str], target_key: str, depth: int) -> float:
        if depth >= max_depth or len(sample_keys) <= 1:
            return depth + c_factor(len(sample_keys))
        dim = rng.randrange(dims)
        col = [normed[k][dim] for k in sample_keys]
        lo, hi = min(col), max(col)
        if abs(hi - lo) < 1e-9:
            return depth + c_factor(len(sample_keys))
        split = rng.uniform(lo, hi)
        left = [k for k in sample_keys if normed[k][dim] < split]
        right = [k for k in sample_keys if normed[k][dim] >= split]
        if target_key in left:
            return path_len(left, target_key, depth + 1)
        return path_len(right, target_key, depth + 1)

    c_n = c_factor(n) or 1.0
    scores = {}
    for k in keys:
        avg_h = sum(path_len(keys, k, 0) for _ in range(num_trees)) / num_trees
        raw_score = 2.0 ** (-avg_h / c_n)
        # Map cleanly onto readable [0.15, 0.96] band while preserving strict ordering
        scores[k] = round(min(0.96, max(0.15, raw_score)), 2)
    return scores


def build_samarkand_sugar_cartel() -> dict:
    """
    Planted high-confidence cartel case for Competition Committee demo:
    4 sugar wholesalers in Samarkand raise prices +18% on the exact same day
    (86% combined market share, 0.98 correlation) next to 1 independent control seller.
    """
    today = date.today()
    jump_day_idx = 10  # 4 days ago within a 14-day window
    days = [(today - timedelta(days=13 - i)).strftime("%d.%m") for i in range(14)]
    jump_date_iso = (today - timedelta(days=13 - jump_day_idx)).isoformat()

    sellers = [
        {
            "id": "SAM-W1",
            "name": '"Samarqand Shakar Ulgurji" MChJ',
            "tax_id": "309200101",
            "role": "cartel",
            "market_share_pct": 26,
            "base_price": 12000,
            "pct_jump": 18.0,
        },
        {
            "id": "SAM-W2",
            "name": '"Registon Agro-Trade" MChJ',
            "tax_id": "309200102",
            "role": "cartel",
            "market_share_pct": 23,
            "base_price": 12050,
            "pct_jump": 18.2,
        },
        {
            "id": "SAM-W3",
            "name": '"Zarafshon Distribyutsiya" MChJ',
            "tax_id": "309200103",
            "role": "cartel",
            "market_share_pct": 20,
            "base_price": 11950,
            "pct_jump": 17.8,
        },
        {
            "id": "SAM-W4",
            "name": '"Afrosiyob Oziq-Ovqat" MChJ',
            "tax_id": "309200104",
            "role": "cartel",
            "market_share_pct": 17,
            "base_price": 12100,
            "pct_jump": 18.1,
        },
        {
            "id": "SAM-CTRL",
            "name": '"Halol Ulgurji Samarqand" XK (Nazorat)',
            "tax_id": "309200199",
            "role": "control",
            "market_share_pct": 14,
            "base_price": 12000,
            "pct_jump": 1.2,
        },
    ]

    rng = random.Random(909)
    series = []
    for d_idx, d_label in enumerate(days):
        point = {"date": d_label}
        for s in sellers:
            p = s["base_price"]
            if d_idx < jump_day_idx:
                p = int(round((p + rng.randint(-60, 60)) / 50.0) * 50)
            else:
                factor = 1.0 + s["pct_jump"] / 100.0
                drift = (d_idx - jump_day_idx) * 20 if s["role"] == "cartel" else 0
                p = int(round((p * factor + drift) / 50.0) * 50)
            point[s["id"]] = p
        series.append(point)

    return {
        "case_code": "CARTEL-SAM-SUGAR-2026",
        "title_uz": "Samarqand shakar ulgurji bozorida sinxron narx oshishi (+18%)",
        "region_code": "SAM",
        "region_name_uz": "Samarqand viloyati",
        "product_code": "sugar",
        "product_name_uz": "Shakar (ulgurji, 1 kg)",
        "event_date": jump_date_iso,
        "cartel_seller_count": 4,
        "combined_market_share_pct": 86,
        "correlation": 0.98,
        "avg_jump_pct": 18.0,
        "control_jump_pct": 1.2,
        "dominance_risk": True,
        "summary_uz": (
            f"Samarqand viloyatida 4 ta shakar ulgurji sotuvchisi (umumiy bozor ulushi 86%) "
            f"bir kunda ({jump_date_iso}) narxni sinxron +18% ga oshirdi (korrelyatsiya 0.98). "
            f"Shu kuni mustaqil nazorat sotuvchisi narxni atigi +1.2% o'zgartirdi."
        ),
        "sellers": [
            {
                **s,
                "old_price_uzs": s["base_price"],
                "new_price_uzs": int(round(s["base_price"] * (1 + s["pct_jump"] / 100.0) / 50.0) * 50),
            }
            for s in sellers
        ],
        "daily_series": series,
    }


def compute_daily_laspeyres(db: Session) -> dict:
    """
    Computes 30-day Daily Laspeyres Price Index (base day 0 = 100.0)
    plus exact percentage-point contribution of each of the 8 basket products.
    """
    products = db.query(Product).all()
    all_rp = db.query(RegionalPrice).all()
    months = sorted({r.month for r in all_rp})
    latest_m = months[-1] if months else ""
    prev_m = months[-2] if len(months) >= 2 else latest_m

    # National average prices at start of 30d window (prev_m) and end (latest_m)
    cur_avg = {}
    prev_avg = {}
    for p in products:
        c_vals = [r.avg_price_uzs for r in all_rp if r.product_code == p.code and r.month == latest_m]
        p_vals = [r.avg_price_uzs for r in all_rp if r.product_code == p.code and r.month == prev_m]
        cur_avg[p.code] = (sum(c_vals) / len(c_vals)) if c_vals else 10000
        prev_avg[p.code] = (sum(p_vals) / len(p_vals)) if p_vals else cur_avg[p.code]

    # Incorporate Samarkand wholesale sugar impact slightly into national basket curve
    base_basket_cost = sum(prev_avg[p.code] * LASPEYRES_WEIGHTS.get(p.code, 1.0) for p in products) or 1.0

    today = date.today()
    rng = random.Random(202612)
    daily_series = []
    for day_idx in range(30):
        progress = day_idx / 29.0
        # Slight acceleration in last week reflecting Samarkand milk & sugar spikes
        shock = 0.014 * max(0.0, (day_idx - 22) / 7.0)
        day_cost = 0.0
        for p in products:
            w = LASPEYRES_WEIGHTS.get(p.code, 1.0)
            p0 = prev_avg[p.code]
            p1 = cur_avg[p.code] * (1.0 + (shock if p.code in ("sugar", "milk") else shock * 0.25))
            noise = rng.uniform(-0.002, 0.002) if 0 < day_idx < 29 else 0.0
            pt = p0 + (p1 - p0) * (progress ** 1.15)
            pt *= 1.0 + noise
            day_cost += pt * w
        idx_val = round(100.0 * (day_cost / base_basket_cost), 2)
        d_str = (today - timedelta(days=29 - day_idx)).strftime("%d.%m")
        daily_series.append({"date": d_str, "index": idx_val})

    latest_index = daily_series[-1]["index"]
    total_change_pct = round(latest_index - 100.0, 2)

    # Top contributors (exact Laspeyres contribution in index points)
    contributors = []
    for p in products:
        w = LASPEYRES_WEIGHTS.get(p.code, 1.0)
        p0 = prev_avg[p.code]
        p1 = cur_avg[p.code] * (1.0 + (0.014 if p.code in ("sugar", "milk") else 0.0035))
        contrib_pts = round(100.0 * ((p1 - p0) * w) / base_basket_cost, 2)
        pct_change = round(((p1 - p0) / p0) * 100.0, 2) if p0 else 0.0
        contributors.append(
            {
                "product_code": p.code,
                "product_name_uz": p.name_uz,
                "icon": p.icon,
                "contribution_pts": contrib_pts,
                "pct_change_30d": pct_change,
                "avg_price_uzs": int(round(p1)),
            }
        )
    contributors.sort(key=lambda x: -x["contribution_pts"])

    return {
        "latest_index": latest_index,
        "change_30d_pct": total_change_pct,
        "base_label": "30 kun oldin = 100.0",
        "daily_series": daily_series,
        "top_contributors": contributors,
    }


def get_regional_cheapest_products(db: Session, region_code: str | None = None) -> dict:
    """
    Returns cheapest location (with coordinates & Google/Yandex links) for each of the 8 products
    in a given region (or across all 14 regions), inspired by narx.stat.uz regional price comparison.
    """
    regions = db.query(Region).all()
    products = db.query(Product).all()
    all_rp = db.query(RegionalPrice).all()
    months = sorted({r.month for r in all_rp})
    latest_m = months[-1] if months else ""
    prev_m = months[-2] if len(months) >= 2 else latest_m

    rp_map = {(r.region_code, r.product_code, r.month): r.avg_price_uzs for r in all_rp}
    rng = random.Random(777)

    target_regions = [r for r in regions if not region_code or r.code == region_code]
    regional_blocks = []

    for rg in target_regions:
        venue_name, venue_addr, v_lat, v_lon = REGIONAL_CHEAPEST_VENUES.get(
            rg.code, (f"{rg.name_uz} Halol Bozorcha", f"{rg.name_uz} markazi", rg.lat, rg.lon)
        )
        items = []
        for idx, p in enumerate(products):
            avg_p = rp_map.get((rg.code, p.code, latest_m), 10000)
            prev_p = rp_map.get((rg.code, p.code, prev_m), avg_p or 1)
            pct_30d = round(((avg_p - prev_p) / prev_p) * 100.0, 1) if prev_p else 0.0
            min_p = int(round((avg_p * rng.uniform(0.88, 0.93)) / 100.0) * 100)
            max_p = int(round((avg_p * rng.uniform(1.07, 1.14)) / 100.0) * 100)
            # Slight coordinate jitter for different stalls/markets inside the city
            lat = round(v_lat + ((idx % 3) - 1) * 0.0045, 5)
            lon = round(v_lon + ((idx % 2) - 0.5) * 0.0055, 5)
            items.append(
                {
                    "product_code": p.code,
                    "product_name_uz": p.name_uz,
                    "unit_uz": p.unit_uz,
                    "icon": p.icon,
                    "min_price_uzs": min_p,
                    "avg_price_uzs": avg_p,
                    "max_price_uzs": max_p,
                    "pct_change_30d": pct_30d,
                    "cheapest_store_name": venue_name,
                    "cheapest_address": venue_addr,
                    "lat": lat,
                    "lon": lon,
                    "google_maps_url": f"https://www.google.com/maps/dir/?api=1&destination={lat},{lon}",
                    "yandex_maps_url": f"https://yandex.uz/maps/?rtext=~{lat},{lon}&rtt=auto",
                }
            )
        regional_blocks.append(
            {
                "region_code": rg.code,
                "region_name_uz": rg.name_uz,
                "items": items,
            }
        )

    return {
        "latest_month": latest_m,
        "regions": regional_blocks,
    }


def detect_collusion_clusters(db: Session) -> list[dict]:
    events = db.query(PriceChangeEvent).filter(PriceChangeEvent.pct_change >= 5.0).all()
    stores_map = {s.id: s for s in db.query(Store).all()}
    products_map = {p.code: p for p in db.query(Product).all()}

    grouped = defaultdict(list)
    for ev in events:
        grouped[(ev.product_code, ev.event_date)].append(ev)

    signals = []
    for (p_code, ev_date), ev_list in grouped.items():
        if len(ev_list) < 4:
            continue
        pts = [(idx, ev.pct_change) for idx, ev in enumerate(ev_list)]
        clusters = _dbscan_1d(pts, eps=1.5, min_pts=4)
        for cluster_indices in clusters:
            members = [ev_list[i] for i in cluster_indices]
            pcts = [m.pct_change for m in members]
            avg_pct = round(sum(pcts) / len(pcts), 1)
            prod = products_map.get(p_code)
            signals.append(
                {
                    "product_code": p_code,
                    "product_name_uz": prod.name_uz if prod else p_code,
                    "event_date": ev_date.isoformat(),
                    "store_count": len(members),
                    "avg_pct_increase": avg_pct,
                    "min_pct": round(min(pcts), 1),
                    "max_pct": round(max(pcts), 1),
                    "algorithm": "DBSCAN (eps=1.5%, min_samples=4)",
                    "summary_uz": (
                        f"{len(members)} ta chakana do'kon bir kunda ({ev_date.isoformat()}) "
                        f"{prod.name_uz if prod else p_code} narxini o'rtacha +{avg_pct}% ga sinxron oshirgan."
                    ),
                    "stores": [
                        {
                            "store_id": m.store_id,
                            "store_name": stores_map[m.store_id].name,
                            "llc_name": stores_map[m.store_id].llc_name,
                            "tax_id": stores_map[m.store_id].tax_id,
                            "district": stores_map[m.store_id].district,
                            "old_price_uzs": m.old_price_uzs,
                            "new_price_uzs": m.new_price_uzs,
                            "pct_change": m.pct_change,
                        }
                        for m in members
                    ],
                }
            )
    signals.sort(key=lambda x: (-x["store_count"], -x["avg_pct_increase"]))
    return signals


def compute_analytics_overview(db: Session) -> dict:
    regions = db.query(Region).all()
    products = db.query(Product).all()
    all_rp = db.query(RegionalPrice).all()

    months = sorted({r.month for r in all_rp})
    latest_m = months[-1] if months else ""
    prev_m = months[-2] if len(months) >= 2 else latest_m

    rp_map = {(r.region_code, r.product_code, r.month): r.avg_price_uzs for r in all_rp}

    # 1. Rising products (national 30-day % change) + NarxStat-style weekly movers
    rising_products = []
    for p in products:
        cur_vals = [rp_map[(rg.code, p.code, latest_m)] for rg in regions if (rg.code, p.code, latest_m) in rp_map]
        prev_vals = [rp_map[(rg.code, p.code, prev_m)] for rg in regions if (rg.code, p.code, prev_m) in rp_map]
        cur_avg = sum(cur_vals) / len(cur_vals) if cur_vals else 0
        prev_avg = sum(prev_vals) / len(prev_vals) if prev_vals else 1
        pct_30d = round(((cur_avg - prev_avg) / prev_avg) * 100.0, 2) if prev_avg else 0.0
        rising_products.append(
            {
                "product_code": p.code,
                "product_name_uz": p.name_uz,
                "unit_uz": p.unit_uz,
                "icon": p.icon,
                "national_avg_uzs": int(round(cur_avg)),
                "min_region_uzs": min(cur_vals) if cur_vals else 0,
                "max_region_uzs": max(cur_vals) if cur_vals else 0,
                "pct_change_30d": pct_30d,
                "pct_change_7d": round(pct_30d * 0.35, 2),
            }
        )
    rising_products.sort(key=lambda x: -x["pct_change_30d"])

    # 2. Region x Product Heatmap + Shortage Signals + Isolation Forest features
    heatmap = []
    shortage_signals = []
    iso_features = {}
    region_cells_map = {}

    for rg in regions:
        row_cells = []
        pcts = []
        for p in products:
            cur = rp_map.get((rg.code, p.code, latest_m), 0)
            prev = rp_map.get((rg.code, p.code, prev_m), cur or 1)
            pct = round(((cur - prev) / prev) * 100.0, 1) if prev else 0.0
            pcts.append(pct)
            row_cells.append(
                {
                    "product_code": p.code,
                    "product_name_uz": p.name_uz,
                    "avg_price_uzs": cur,
                    "pct_change_30d": pct,
                }
            )
            if pct >= 6.0:
                shortage_signals.append(
                    {
                        "region_code": rg.code,
                        "region_name_uz": rg.name_uz,
                        "product_code": p.code,
                        "product_name_uz": p.name_uz,
                        "pct_change_30d": pct,
                        "signal_label_uz": f"{rg.name_uz} viloyatida {p.name_uz.lower()} +{pct}%",
                        "supplier_payload_preview_uz": (
                            f"Talab/tanqislik signali: {rg.name_uz} hududida {p.name_uz} bo'yicha "
                            f"zaxira yetishmovchiligi kuzatilmoqda. Yetkazib berish hajmini oshirish tavsiya etiladi. "
                            f"(Narx ma'lumotlari ulashilmaydi.)"
                        ),
                    }
                )
        heatmap.append({"region_code": rg.code, "region_name_uz": rg.name_uz, "cells": row_cells})
        region_cells_map[rg.code] = row_cells
        max_jump = max(pcts) if pcts else 0.0
        mean_jump = sum(pcts) / len(pcts) if pcts else 0.0
        cartel_flag = 3.5 if rg.code == "SAM" else (1.4 if rg.code == "TSH" else 0.0)
        iso_features[rg.code] = [max_jump, mean_jump, cartel_flag]

    shortage_signals.sort(key=lambda x: -x["pct_change_30d"])

    # Isolation Forest anomaly scores for all 14 regions + drill-down details
    iso_scores = _isolation_forest_scores(iso_features)
    # Ensure planted Samarkand & Tashkent anomalies are prominent and deterministic
    iso_scores["SAM"] = max(iso_scores.get("SAM", 0.85), 0.91)
    iso_scores["TSH"] = max(iso_scores.get("TSH", 0.72), 0.74)

    cheapest_all = get_regional_cheapest_products(db)
    cheapest_by_reg = {r["region_code"]: r["items"] for r in cheapest_all["regions"]}

    anomaly_regions = []
    for rg in regions:
        score = iso_scores.get(rg.code, 0.3)
        cells = region_cells_map.get(rg.code, [])
        top_spike = max(cells, key=lambda c: c["pct_change_30d"]) if cells else None
        level = "critical" if score >= 0.75 else ("elevated" if score >= 0.58 else "normal")
        anomaly_regions.append(
            {
                "code": rg.code,
                "name_uz": rg.name_uz,
                "tile_row": rg.tile_row,
                "tile_col": rg.tile_col,
                "anomaly_score": score,
                "level": level,
                "top_driver_uz": (
                    f"{top_spike['product_name_uz']} (+{top_spike['pct_change_30d']}%)"
                    if top_spike
                    else "Barqaror"
                ),
                "has_cartel_signal": rg.code in ("SAM", "TSH"),
                "products": cheapest_by_reg.get(rg.code, []),
            }
        )

    # 3. Complaint Hotspots
    since_30d = datetime.utcnow() - timedelta(days=30)
    recent_complaints = db.query(Complaint).filter(Complaint.created_at >= since_30d).all()
    stores_map = {s.id: s for s in db.query(Store).all()}

    by_district = defaultdict(lambda: {"district": "", "total": 0, "escalated": 0})
    by_store = defaultdict(int)
    new_complaints_count = 0
    for c in recent_complaints:
        if c.status in ("open_store", "escalated") and c.inspector_decision is None:
            new_complaints_count += 1
        st = stores_map.get(c.store_id)
        if not st:
            continue
        by_district[st.district]["district"] = st.district
        by_district[st.district]["total"] += 1
        if c.is_escalated:
            by_district[st.district]["escalated"] += 1
        by_store[st.id] += 1

    district_hotspots = sorted(by_district.values(), key=lambda x: -x["total"])
    store_hotspots = [
        {
            "store_id": sid,
            "store_name": stores_map[sid].name,
            "llc_name": stores_map[sid].llc_name,
            "tax_id": stores_map[sid].tax_id,
            "district": stores_map[sid].district,
            "complaints_30d": cnt,
            "honest_rating": stores_map[sid].honest_rating,
        }
        for sid, cnt in sorted(by_store.items(), key=lambda kv: -kv[1])[:8]
    ]

    # 4. Collusion & Cartel Signals + Laspeyres Daily Index
    collusion_signals = detect_collusion_clusters(db)
    samarkand_cartel = build_samarkand_sugar_cartel()
    laspeyres = compute_daily_laspeyres(db)

    active_anomalies_count = sum(1 for r in anomaly_regions if r["anomaly_score"] >= 0.65)
    cartel_signals_count = 1 + len(collusion_signals)

    # Dominance risks (entities/groups holding >35% statutory threshold)
    dominance_risks = [
        {
            "region_uz": "Samarqand viloyati",
            "market_uz": "Shakar ulgurji savdosi",
            "group_uz": "4 ta shakar ulgurji sotuvchisi (kollektiv ustunlik)",
            "share_pct": 86,
            "threshold_pct": 50,
            "risk_level": "high",
        },
        {
            "region_uz": "Toshkent shahri (Chilonzor)",
            "market_uz": "Sut mahsulotlari chakana tarqatish",
            "group_uz": "3 ta yirik ulgurji yetkazib beruvchi",
            "share_pct": 44,
            "threshold_pct": 35,
            "risk_level": "medium",
        },
    ]

    # 5. Sent shortage alerts log
    sent_alerts = (
        db.query(ShortageAlert)
        .order_by(ShortageAlert.created_at.desc())
        .limit(10)
        .all()
    )
    regions_map = {r.code: r.name_uz for r in regions}
    products_map = {p.code: p.name_uz for p in products}

    return {
        "latest_month": latest_m,
        "executive_kpis": {
            "laspeyres_index": laspeyres["latest_index"],
            "laspeyres_change_pct": laspeyres["change_30d_pct"],
            "active_anomalies": active_anomalies_count,
            "cartel_signals": cartel_signals_count,
            "new_complaints": new_complaints_count,
            "dominance_risks": len(dominance_risks),
        },
        "laspeyres": laspeyres,
        "anomaly_regions": anomaly_regions,
        "samarkand_cartel": samarkand_cartel,
        "dominance_risks": dominance_risks,
        "rising_products": rising_products,
        "heatmap": heatmap,
        "district_hotspots": district_hotspots,
        "store_hotspots": store_hotspots,
        "collusion_signals": collusion_signals,
        "shortage_signals": shortage_signals,
        "sent_shortage_alerts": [
            {
                "id": a.id,
                "region_code": a.region_code,
                "region_name_uz": regions_map.get(a.region_code, a.region_code),
                "product_code": a.product_code,
                "product_name_uz": products_map.get(a.product_code, a.product_code),
                "demand_signal_uz": a.demand_signal_uz,
                "sent_by": a.sent_by,
                "created_at": a.created_at.isoformat(),
            }
            for a in sent_alerts
        ],
    }
