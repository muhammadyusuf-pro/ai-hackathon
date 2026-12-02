import React, { useEffect, useState } from 'react';
import { Wallet, QrCode, Gift, ShieldCheck, Bell, CheckCircle2, Info } from 'lucide-react';
import { api } from '../../api/client';
import { formatUzs } from '../../constants/uzbekistan';

export default function RewardsWallet() {
  const [wallet, setWallet] = useState(null);
  const [qrInput, setQrInput] = useState('SLQ-2026-HALOL-7741');
  const [scanResult, setScanResult] = useState(null);
  const [redeemResult, setRedeemResult] = useState(null);
  const [selectedPartner, setSelectedPartner] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const loadWallet = () => {
    api
      .getWallet(1)
      .then((d) => {
        setWallet(d);
        if (!selectedPartner && d.partner_honest_stores?.length) {
          setSelectedPartner(String(d.partner_honest_stores[0].store_id));
        }
      })
      .catch((e) => setError(e.message));
  };

  useEffect(() => {
    loadWallet();
  }, []);

  const handleScan = async (customCode) => {
    setError('');
    setScanResult(null);
    setBusy(true);
    try {
      const code = customCode || qrInput;
      const res = await api.scanReceipt({ user_id: 1, qr_code: code });
      setScanResult(res);
      loadWallet();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const handleRedeem = async () => {
    if (!selectedPartner) return;
    setError('');
    setRedeemResult(null);
    setBusy(true);
    try {
      const res = await api.redeemPoints({
        user_id: 1,
        store_id: Number(selectedPartner),
        points: 500,
      });
      setRedeemResult(res);
      loadWallet();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  if (!wallet) return <div className="p-6 text-sm text-slate-500">Hamyon yuklanmoqda...</div>;

  return (
    <div className="space-y-5">
      {/* Core Principle Banner */}
      <div className="rounded-2xl bg-emerald-900 text-white p-5 shadow-md">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="text-xs uppercase tracking-wider text-emerald-200 font-semibold flex items-center gap-1.5">
              <Wallet className="w-4 h-4" /> Halol Xarid Hamyoni — {wallet.user.display_name}
            </div>
            <div className="text-3xl font-extrabold mt-1">
              {wallet.user.points_balance.toLocaleString('ru-RU')} <span className="text-lg font-semibold text-emerald-200">ball</span>
            </div>
            <div className="text-xs text-emerald-100 mt-0.5">
              Qiymati: ~{formatUzs(wallet.user.points_value_uzs)} (hamkor do'konlarda chegirma)
            </div>
          </div>
          <div className="bg-emerald-800/70 rounded-xl p-3 text-right border border-emerald-700">
            <div className="text-[11px] text-emerald-200">Iste'molchi ishonch reytingi</div>
            <div className="text-xl font-bold">{wallet.user.trust_score} / 100</div>
            <div className="text-[11px] text-emerald-200">
              Kunlik murojaat: {wallet.user.daily_complaints_used}/{wallet.user.daily_complaint_limit}
            </div>
          </div>
        </div>
        <div className="mt-4 pt-3 border-t border-emerald-800 text-xs text-emerald-100 flex items-start gap-2">
          <Info className="w-4 h-4 shrink-0 mt-0.5 text-emerald-300" />
          <span>{wallet.policy_note_uz}</span>
        </div>
      </div>

      {/* Receipt QR Scanner (Mock Soliq Tax Integration) */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm space-y-3">
        <h3 className="font-bold text-slate-900 text-base flex items-center gap-2">
          <QrCode className="w-5 h-5 text-emerald-600" /> Xarid chekini skanerlash (Soliq QR — Demo)
        </h3>
        <p className="text-xs text-slate-500">
          "Halol narx" (80+) belgili do'kondagi xarid chekini skanerlang va do'kon marketing byudjeti hisobidan keshbek oling.
        </p>

        <div className="flex flex-wrap gap-2">
          <input
            type="text"
            value={qrInput}
            onChange={(e) => setQrInput(e.target.value)}
            placeholder="SLQ-2026-..."
            className="flex-1 min-w-[200px] rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => handleScan()}
            className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50"
          >
            Chekni tekshirish
          </button>
        </div>

        <div className="flex flex-wrap gap-2 pt-1">
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              const code = `SLQ-2026-HALOL-${Math.floor(1000 + Math.random() * 8999)}`;
              setQrInput(code);
              handleScan(code);
            }}
            className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100"
          >
            ✅ Demo QR: Halol Savdo (Halol narx 94)
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              const code = `SLQ-2026-NAMUNA-${Math.floor(1000 + Math.random() * 8999)}`;
              setQrInput(code);
              handleScan(code);
            }}
            className="text-xs font-medium px-3 py-1.5 rounded-lg bg-slate-100 text-slate-700 border border-slate-200 hover:bg-slate-200"
          >
            ⚠️ Demo QR: Namuna Market (reyting 62 — keshbek yo'q)
          </button>
        </div>

        {error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">{error}</div>}

        {scanResult && (
          <div
            className={`p-3.5 rounded-xl border text-xs space-y-1 ${
              scanResult.awarded
                ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
                : 'bg-amber-50 border-amber-300 text-amber-950'
            }`}
          >
            <div className="font-bold flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4" /> {scanResult.message_uz}
            </div>
            <div className="text-[11px] opacity-80">
              Do'kon: {scanResult.verified_receipt.llc_name} (STIR: {scanResult.verified_receipt.tax_id}) •
              To'langan summa: {formatUzs(scanResult.verified_receipt.paid_total_uzs)}
            </div>
          </div>
        )}
      </div>

      {/* Redeem Points */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm space-y-3">
        <h3 className="font-bold text-slate-900 text-base flex items-center gap-2">
          <Gift className="w-5 h-5 text-indigo-600" /> Ballarni chegirmaga almashtirish
        </h3>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedPartner}
            onChange={(e) => setSelectedPartner(e.target.value)}
            className="flex-1 min-w-[200px] rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
          >
            {wallet.partner_honest_stores.map((s) => (
              <option key={s.store_id} value={s.store_id}>
                {s.name} ({s.district}) — Halol narx {s.honest_rating}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={busy || wallet.user.points_balance < 500}
            onClick={handleRedeem}
            className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 disabled:opacity-50"
          >
            500 ball → 5 000 so'm kupon
          </button>
        </div>
        {redeemResult && (
          <div className="p-3 rounded-xl bg-indigo-50 border border-indigo-200 text-xs text-indigo-950 font-medium">
            🎟️ {redeemResult.message_uz}
          </div>
        )}
      </div>

      {/* Notifications & History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <h4 className="font-bold text-slate-900 text-sm flex items-center gap-1.5 mb-3">
            <Bell className="w-4 h-4 text-amber-600" /> Bildirishnomalar
          </h4>
          <div className="space-y-2">
            {wallet.notifications.map((n) => (
              <div key={n.id} className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 text-xs text-slate-700">
                {n.message_uz}
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <h4 className="font-bold text-slate-900 text-sm flex items-center gap-1.5 mb-3">
            <ShieldCheck className="w-4 h-4 text-emerald-600" /> Ballar tarixi
          </h4>
          <div className="space-y-2">
            {wallet.transactions.map((t) => (
              <div key={t.id} className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-100 text-xs">
                <div>
                  <div className="font-medium text-slate-800">{t.description_uz}</div>
                  {t.receipt_code && <div className="text-[11px] font-mono text-slate-400">Chek: {t.receipt_code}</div>}
                </div>
                <span className={`font-bold shrink-0 ${t.points > 0 ? 'text-emerald-700' : 'text-indigo-700'}`}>
                  {t.points > 0 ? `+${t.points}` : t.points} ball
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
