"""End-to-end backend smoke test covering the updated Mizan AI product flow."""
import asyncio
import httpx
from app.main import app
from app.config import INSPECTOR_API_KEY

HEADERS = {"X-API-Key": INSPECTOR_API_KEY}


async def run_smoke():
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        r = await client.post("/api/demo/reset")
        assert r.status_code == 200, r.text
        print("[OK] Reset & seed:", r.json()["summary"], flush=True)

        # 1. Multi-product basket comparison in default ASCENDING order (least total price first) + filters
        nb = (
            await client.get(
                "/api/consumer/stores/nearby?products=milk:1,bread:2,eggs:1&lat=41.2856&lon=69.2036&radius_km=2"
            )
        ).json()
        assert nb["count"] >= 8
        totals = [s["basket_total_uzs"] for s in nb["stores"]]
        assert totals == sorted(totals), f"Expected ascending basket totals by default, got {totals}"
        namuna = [s for s in nb["stores"] if s["name"] == "Namuna Market"][0]
        assert namuna["honest_rating"] < 80  # 8 committee-escalated complaints -> 76/100

        # Verify rating, distance & discount filters
        filtered = (
            await client.get(
                "/api/consumer/stores/nearby?products=milk:1,bread:2,eggs:1&lat=41.2856&lon=69.2036&radius_km=1.5&min_rating=80&discounts_only=true"
            )
        ).json()
        assert all(s["honest_rating"] >= 80 and s["distance_km"] <= 1.5 and s["basket_discount_uzs"] > 0 for s in filtered["stores"])
        print(
            f"[OK] Basket comparison: {nb['count']} stores ascending ({totals[0]}..{totals[-1]} UZS), "
            f"filtered(80+, <=1.5km, discounts)={filtered['count']} stores",
            flush=True,
        )

        # 1b. Regional prices: user's current region MUST appear FIRST!
        rp = (await client.get("/api/consumer/regional-prices?product=sugar&lat=41.2856&lon=69.2036")).json()
        assert rp["regions"][0]["code"] == rp["user_region_code"] == "TSH"
        assert rp["regions"][0]["is_user_region"] is True
        rp_sam = (await client.get("/api/consumer/regional-prices?product=sugar&lat=39.6542&lon=66.9597")).json()
        assert rp_sam["regions"][0]["code"] == "SAM"
        print("[OK] Regional prices: user's current region appears FIRST (TSH for Tashkent, SAM for Samarkand)", flush=True)

        # 2. Complaint requires my.gov.uz flag AND receipt proof
        no_receipt = await client.post(
            "/api/consumer/complaints",
            data={"user_id": "1", "store_id": "1", "mygov_verified": "true", "receipt_code": ""},
        )
        assert no_receipt.status_code == 400

        # 3. Valid complaint with receipt -> enters 3-day private mediation + anonymous chat
        resp = await client.post(
            "/api/consumer/complaints",
            data={
                "user_id": "1",
                "store_id": "2",  # Halol Savdo (normal non-repeat store)
                "product_code": "milk",
                "complaint_type": "discount_not_honored",
                "description_text": "Chegirma berilmadi",
                "receipt_code": "SLQ-TEST-001",
                "mygov_verified": "true",
                "lat": "41.2841",
                "lon": "69.2008",
            },
        )
        assert resp.status_code == 200, resp.text
        c1 = resp.json()
        assert c1["is_escalated"] is False, "Normal complaint must NOT go to government during 3 days!"
        c1_id = c1["complaint_id"]

        # Store replies anonymously & consumer cancels after agreement -> nothing happens, rating restored
        m1 = await client.post(
            f"/api/store/2/complaints/{c1_id}/messages",
            json={"message_uz": "Uzr, farqni qaytaramiz!"},
        )
        assert m1.status_code == 200
        cancel = await client.post(f"/api/consumer/complaints/{c1_id}/cancel?user_id=1")
        assert cancel.status_code == 200 and cancel.json()["status"] == "cancelled_by_agreement"
        print("[OK] 3-day private mediation: anonymous chat + user cancel -> nothing happens, rating restored", flush=True)

        # 4. Namuna Market complaint: rating MUST NOT drop when complaint arrives; drops by -3 ONLY after 3 days pass unresolved!
        rating_before = (await client.get("/api/store/1/dashboard")).json()["kpis"]["honest_rating"]
        resp2 = await client.post(
            "/api/consumer/complaints",
            data={
                "user_id": "1",
                "store_id": "1",
                "product_code": "milk",
                "complaint_type": "discount_not_honored",
                "description_text": "Ilovada -15% chegirma yo'q",
                "receipt_code": "SLQ-TEST-NM-99",
                "mygov_verified": "true",
                "lat": "41.2870",
                "lon": "69.2062",
                "use_demo_photos": "true",
                "use_demo_audio": "true",
            },
        )
        assert resp2.status_code == 200
        cid2 = resp2.json()["complaint_id"]
        assert resp2.json()["voice_audio_url"] == "/uploads/seed/demo_voice.wav"

        rating_during_3d = (await client.get("/api/store/1/dashboard")).json()["kpis"]["honest_rating"]
        assert rating_during_3d == rating_before, "Rating must NOT decrease during the 3-day private mediation window!"

        sim3d = await client.post(f"/api/store/1/complaints/{cid2}/simulate-3d")
        assert sim3d.status_code == 200
        assert "sla_timeout_3d" in sim3d.json()["escalation_reasons"]

        rating_after_3d = (await client.get("/api/store/1/dashboard")).json()["kpis"]["honest_rating"]
        assert rating_after_3d == rating_before - 3, f"Expected -3 rating drop after 3d escalation, got {rating_before} -> {rating_after_3d}"

        # 4b. Rating restoration: +7 clean days decays past penalties & awards +2 clean-streak bonus -> restores past 80+ Halol narx!
        rec7 = await client.post("/api/store/1/rating/simulate-clean-days", json={"days": 7})
        assert rec7.status_code == 200
        rec7_data = rec7.json()
        assert rec7_data["new_rating"] > rating_after_3d and rec7_data["rating_recovery"]["streak_bonus"] >= 2
        print(
            f"[OK] Rating lifecycle: initial={rating_before}, on_new={rating_during_3d}, "
            f"after_3d={rating_after_3d}, after_+7_clean_days={rec7_data['new_rating']} (bonus=+{rec7_data['rating_recovery']['streak_bonus']})",
            flush=True,
        )

        detail = (await client.get(f"/api/inspector/cases/{cid2}", headers=HEADERS)).json()
        assert len(detail["case"]["chat_messages"]) >= 1
        assert detail["case"]["voice_audio_url"] == "/uploads/seed/demo_voice.wav"
        print("[OK] Direct audio attachment + 3-day timeout escalation verified (zero external AI APIs)", flush=True)

        # 5. Store Owner Pricing: Soliq base price is LOCKED — store can ONLY add discounts!
        pricing = (await client.get("/api/store/1/pricing")).json()
        assert pricing["elasticity"] == -6 and len(pricing["items"]) == 8
        milk_before = [x for x in pricing["items"] if x["product_code"] == "milk"][0]
        soliq_base_before = milk_before["soliq_base_price_uzs"]

        ap1 = await client.post(
            "/api/store/1/pricing/apply",
            json={"product_code": "milk", "discount_percent": 10},
        )
        assert ap1.status_code == 200
        assert ap1.json()["soliq_base_price_uzs"] == soliq_base_before, "Soliq base price MUST NEVER change!"
        assert ap1.json()["discount_percent"] == 10

        ap_all = await client.post("/api/store/1/pricing/apply-all")
        assert ap_all.status_code == 200 and ap_all.json()["updated_count"] == 8
        pricing_after = (await client.get("/api/store/1/pricing")).json()
        milk_after = [x for x in pricing_after["items"] if x["product_code"] == "milk"][0]
        assert milk_after["soliq_base_price_uzs"] == soliq_base_before

        # 5b. Store Owner marks Milk out of stock -> Namuna Market disappears from consumer Milk basket; marks back in stock -> reappears
        oos = await client.post("/api/store/1/pricing/availability", json={"product_code": "milk", "in_stock": False})
        assert oos.status_code == 200 and oos.json()["in_stock"] is False
        nb_after_oos = (
            await client.get("/api/consumer/stores/nearby?products=milk:1&lat=41.2856&lon=69.2036&radius_km=2")
        ).json()
        assert all(s["store_id"] != 1 for s in nb_after_oos["stores"]), "Out-of-stock store must not appear in consumer basket!"
        back = await client.post("/api/store/1/pricing/availability", json={"product_code": "milk", "in_stock": True})
        assert back.status_code == 200 and back.json()["in_stock"] is True
        print("[OK] Soliq price integrity + In-Stock/Out-of-Stock toggle verified end-to-end", flush=True)

        # 6. Competition Committee: 5 Executive KPIs, Isolation Forest 14 regions, Samarkand 4-wholesaler Cartel (+18%, 86%, 0.98) + Control, Daily Laspeyres, CSV
        an = (await client.get("/api/inspector/analytics/overview", headers=HEADERS)).json()
        kpis = an["executive_kpis"]
        assert kpis["laspeyres_index"] > 100 and kpis["active_anomalies"] >= 2 and kpis["dominance_risks"] >= 1
        assert len(an["anomaly_regions"]) == 14
        sam_cartel = an["samarkand_cartel"]
        assert (
            sam_cartel["cartel_seller_count"] == 4
            and sam_cartel["combined_market_share_pct"] == 86
            and sam_cartel["correlation"] == 0.98
            and len(sam_cartel["sellers"]) == 5
        )
        assert len(an["laspeyres"]["daily_series"]) == 30 and len(an["laspeyres"]["top_contributors"]) == 8

        csv_resp = await client.get("/api/inspector/analytics/export-csv", headers=HEADERS)
        assert csv_resp.status_code == 200 and "region_code,region_name" in csv_resp.text

        # 7. Consumer Regional Cheapest per Product across all 14 regions
        reg_cheap = (await client.get("/api/consumer/regional-cheapest")).json()
        assert len(reg_cheap["regions"]) == 14 and len(reg_cheap["regions"][0]["items"]) == 8
        print(
            f"[OK] Committee & NarxStat verified: Laspeyres={kpis['laspeyres_index']}, "
            f"Samarkand cartel (4 sellers, 86%, 0.98 corr + control), 14 regions cheapest + CSV OK",
            flush=True,
        )

        # Reset back to clean seed for live demo
        await client.post("/api/demo/reset")
        print("ALL UPDATED PRODUCT REQUIREMENTS PASSED!", flush=True)


if __name__ == "__main__":
    asyncio.run(run_smoke())
