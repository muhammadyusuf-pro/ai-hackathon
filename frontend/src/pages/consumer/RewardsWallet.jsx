import React, { useEffect, useState } from 'react';
import { Wallet, QrCode, Gift, ShieldCheck, Bell, CheckCircle2, AlertCircle, Ticket, Info } from 'lucide-react';
import { api } from '../../api/client';
import { formatUzs } from '../../constants/uzbekistan';

export default function RewardsWallet() {
  const [wallet, setWallet] = useState(null);
  const [qrInput, setQrInput] = useState('SLQ-2026-FAIR-7741');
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

  if (!wallet) return <div className="surface p-6 text-sm text-zinc-500">Hamyon yuklanmoqda...</div>;

  return (
    <div className="space-y-6">
      {/* Executive Dark Fintech Wallet Card */}
      <div className="rounded-2xl bg-zinc-950 dark:bg-obsidian-900 border border-zinc-800 text-white p-6 shadow-lg">
        <div className="flex flex-wrap items-start justify-between gap-6">
          <div>
            <div className="text-[11px] uppercase tracking-wider text-emerald-400 font-semibold flex items-center gap-1.5">
              <Wallet className="w-3.5 h-3.5" /> Ishonchli Xarid Hamyoni · {wallet.user.display_name}
            </div>
            <div className="text-4xl font-extrabold tracking-tight mt-2 num">
              {wallet.user.points_balance.toLocaleString('ru-RU')}{' '}
              <span className="text-base font-semibold text-zinc-400">ball</span>
            </div>
            <div className="text-xs text-zinc-400 mt-1 num">
              Taxminiy qiymati: {formatUzs(wallet.user.points_value_uzs)}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-left">
            <div className="rounded-xl bg-white/5 border border-white/10 px-4 py-3">
              <div className="text-[10px] uppercase tracking-wider text-zinc-400">Ishonch reytingi</div>
              <div className="text-xl font-extrabold mt-0.5 num">{wallet.user.trust_score}/100</div>
            </div>
            <div className="rounded-xl bg-white/5 border border-white/10 px-4 py-3">
              <div className="text-[10px] uppercase tracking-wider text-zinc-400">Kunlik murojaat</div>
              <div className="text-xl font-extrabold mt-0.5 num">
                {wallet.user.daily_complaints_used}/{wallet.user.daily_complaint_limit}
              </div>
            </div>
          </div>
        </div>

        <div className="mt-5 pt-4 border-t border-white/10 text-xs text-zinc-400 flex items-center gap-2">
          <Info className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{wallet.policy_note_uz}</span>
        </div>
      </div>

      {/* Receipt QR Scanner + Redeem Split */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="surface p-5 space-y-4">
          <div>
            <h3 className="font-bold text-zinc-950 dark:text-white text-sm flex items-center gap-2">
              <QrCode className="w-4 h-4 text-emerald-600" /> Xarid chekini skanerlash (Soliq QR)
            </h3>
            <p className="text-xs text-zinc-500 mt-0.5">
              Faqat "Adolatli narx" (80+) do'konlaridagi xaridlar uchun keshbek beriladi.
            </p>
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              value={qrInput}
              onChange={(e) => setQrInput(e.target.value)}
              placeholder="SLQ-2026-..."
              className="flex-1 rounded-xl border border-zinc-200 dark:border-obsidian-700 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => handleScan()}
              className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:opacity-50"
            >
              Tekshirish
            </button>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                const code = `SLQ-2026-FAIR-${Math.floor(1000 + Math.random() * 8999)}`;
                setQrInput(code);
                handleScan(code);
              }}
              className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 hover:opacity-90"
            >
              <CheckCircle2 className="w-3.5 h-3.5" /> Demo: Adolat Savdo (94)
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                const code = `SLQ-2026-NAMUNA-${Math.floor(1000 + Math.random() * 8999)}`;
                setQrInput(code);
                handleScan(code);
              }}
              className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg bg-zinc-100 dark:bg-obsidian-800 text-zinc-600 dark:text-zinc-300 border border-zinc-200 dark:border-obsidian-700 hover:opacity-90"
            >
              <AlertCircle className="w-3.5 h-3.5" /> Demo: Namuna Market (64)
            </button>
          </div>

          {error && <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">{error}</div>}

          {scanResult && (
            <div
              className={`p-3.5 rounded-xl border text-xs space-y-1 ${
                scanResult.awarded
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                  : 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200'
              }`}
            >
              <div className="font-bold flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 shrink-0" /> {scanResult.message_uz}
              </div>
              <div className="text-[11px] opacity-80 num">
                {scanResult.verified_receipt.llc_name} · STIR {scanResult.verified_receipt.tax_id} ·{' '}
                {formatUzs(scanResult.verified_receipt.paid_total_uzs)}
              </div>
            </div>
          )}
        </div>

        <div className="surface p-5 space-y-4">
          <div>
            <h3 className="font-bold text-zinc-950 dark:text-white text-sm flex items-center gap-2">
              <Gift className="w-4 h-4 text-emerald-600" /> Ballarni chegirma kuponiga almashtirish
            </h3>
            <p className="text-xs text-zinc-500 mt-0.5">500 ball = 5 000 so'mlik hamkor do'kon kuponi.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <select
              value={selectedPartner}
              onChange={(e) => setSelectedPartner(e.target.value)}
              className="flex-1 min-w-[180px] rounded-xl border border-zinc-200 dark:border-obsidian-700 px-3 py-2 text-sm bg-white dark:bg-obsidian-850"
            >
              {wallet.partner_honest_stores.map((s) => (
                <option key={s.store_id} value={s.store_id}>
                  {s.name} ({s.district}) · {s.honest_rating}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={busy || wallet.user.points_balance < 500}
              onClick={handleRedeem}
              className="px-4 py-2 rounded-xl bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 text-xs font-bold hover:opacity-90 disabled:opacity-50"
            >
              500 ball almashtirish
            </button>
          </div>
          {redeemResult && (
            <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-900 dark:text-emerald-200 font-medium flex items-center gap-2">
              <Ticket className="w-4 h-4 text-emerald-600 shrink-0" /> {redeemResult.message_uz}
            </div>
          )}
        </div>
      </div>

      {/* History & Notifications */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="surface p-5 space-y-3">
          <h4 className="font-bold text-zinc-950 dark:text-white text-sm flex items-center gap-2">
            <Bell className="w-4 h-4 text-zinc-400" /> Bildirishnomalar
          </h4>
          <div className="space-y-2">
            {wallet.notifications.map((n) => (
              <div key={n.id} className="surface-subtle p-3 text-xs text-zinc-700 dark:text-zinc-300">
                {n.message_uz}
              </div>
            ))}
          </div>
        </div>

        <div className="surface p-5 space-y-3">
          <h4 className="font-bold text-zinc-950 dark:text-white text-sm flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-600" /> Tranzaksiyalar tarixi
          </h4>
          <div className="space-y-2">
            {wallet.transactions.map((t) => (
              <div key={t.id} className="surface-subtle flex items-center justify-between gap-2 p-3 text-xs">
                <div className="min-w-0">
                  <div className="font-medium text-zinc-900 dark:text-zinc-100 truncate">{t.description_uz}</div>
                  {t.receipt_code && <div className="text-[11px] font-mono text-zinc-400">{t.receipt_code}</div>}
                </div>
                <span
                  className={`font-bold shrink-0 num ${
                    t.points > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-zinc-600 dark:text-zinc-300'
                  }`}
                >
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
