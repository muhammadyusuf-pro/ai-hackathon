import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  FlaskConical,
  AlertOctagon,
  Network,
  TrendingUp,
  Percent,
  Play,
  Plus,
  Trash2,
  RefreshCw,
  Tag,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  ReferenceLine,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Cell,
} from 'recharts';
import { api } from '../api/client';
import { formatUzs } from '../constants/uzbekistan';

const WINDOWS = [
  { id: 'iforest', title: 'Isolation Forest', sub: 'Anomaliya detektori', icon: AlertOctagon },
  { id: 'dbscan', title: 'DBSCAN', sub: 'Kartel klasterlash', icon: Network },
  { id: 'lasso_price', title: 'Lasso · Narx', sub: 'Oziq-ovqat narx prognozi', icon: TrendingUp },
  { id: 'lasso_inflation', title: 'Lasso · Inflyatsiya', sub: '1–3 oylik inflyatsiya', icon: Percent },
  { id: 'fake_discount', title: 'Chegirma Auditi', sub: 'Soxta chegirma detektori', icon: Tag },
];

export default function JudgeMlLabModal({ open, onClose }) {
  const [activeWin, setActiveWin] = useState('iforest');
  const [meta, setMeta] = useState(null);

  useEffect(() => {
    if (!open) return;
    api.getMlLabMetadata().then(setMeta).catch(console.error);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[200] bg-zinc-950/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-5xl max-h-[92vh] flex flex-col rounded-2xl bg-white dark:bg-obsidian-900 border border-zinc-200 dark:border-obsidian-700 shadow-2xl overflow-hidden">
        {/* Modal Header */}
        <div className="px-5 py-4 border-b border-zinc-200 dark:border-obsidian-700 flex items-center justify-between gap-3 bg-zinc-50/80 dark:bg-obsidian-950/60">
          <div className="flex items-center gap-3">
            <span className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <FlaskConical className="w-5 h-5" />
            </span>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                Hakamlar sinov laboratoriyasi · Real ML modellar
              </div>
              <h2 className="text-base font-extrabold text-zinc-950 dark:text-white">
                Mizan AI — Interaktiv Model Sinov Oynalari
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-obsidian-800 transition"
            title="Yopish (Esc)"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 5 Separate Model Window Switcher */}
        <div className="px-5 py-3 border-b border-zinc-200/80 dark:border-obsidian-800 grid grid-cols-2 lg:grid-cols-5 gap-2 bg-white dark:bg-obsidian-900">
          {WINDOWS.map((w) => {
            const Icon = w.icon;
            const active = activeWin === w.id;
            return (
              <button
                key={w.id}
                type="button"
                onClick={() => setActiveWin(w.id)}
                className={`text-left rounded-xl border px-3 py-2.5 transition flex items-center gap-2.5 ${
                  active
                    ? 'bg-zinc-950 dark:bg-emerald-600 text-white border-zinc-950 dark:border-emerald-600 shadow-sm'
                    : 'bg-zinc-50 dark:bg-obsidian-850 text-zinc-700 dark:text-zinc-200 border-zinc-200 dark:border-obsidian-700 hover:border-zinc-400'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-emerald-600 dark:text-emerald-400'}`} />
                <div className="min-w-0">
                  <div className="text-xs font-extrabold truncate">{w.title}</div>
                  <div className={`text-[10px] truncate ${active ? 'text-white/80' : 'text-zinc-400'}`}>{w.sub}</div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Active Model Window Content */}
        <div className="flex-1 overflow-y-auto p-5">
          {activeWin === 'iforest' && <IsolationForestWindow />}
          {activeWin === 'dbscan' && <DbscanWindow />}
          {activeWin === 'lasso_price' && <LassoPriceWindow meta={meta} />}
          {activeWin === 'lasso_inflation' && <LassoInflationWindow meta={meta} />}
          {activeWin === 'fake_discount' && <FakeDiscountWindow />}
        </div>
      </div>
    </div>,
    document.body
  );
}

/* ============================================================================
   WINDOW 1: ISOLATION FOREST (Regional Anomaly Detector)
============================================================================ */
function IsolationForestWindow() {
  const [regionName, setRegionName] = useState('Test Hudud (Hakam)');
  const [maxJump, setMaxJump] = useState(14.5);
  const [meanJump, setMeanJump] = useState(5.8);
  const [cartelSignal, setCartelSignal] = useState(2.5);
  const [res, setRes] = useState(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');

  const run = async (overrides = null) => {
    setLoading(true);
    setErr('');
    try {
      const payload = overrides || {
        region_name: regionName,
        max_jump_pct: Number(maxJump),
        mean_jump_pct: Number(meanJump),
        cartel_signal: Number(cartelSignal),
      };
      const out = await api.runIsolationForestLab(payload);
      setRes(out);
    } catch (e) {
      setErr(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    run();
  }, []);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-extrabold text-zinc-950 dark:text-white">
            Isolation Forest — Hududiy Narx Anomaliyasi Sinovi
          </h3>
          <p className="text-xs text-zinc-500">
            O'z qiymatlaringizni kiriting — model 14 ta real hudud fonida 60 ta izolyatsiya daraxti bilan anomaliya balini (0.15–0.96) hisoblaydi.
          </p>
        </div>
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={() => {
              setRegionName('Normal Hudud (Sinov)');
              setMaxJump(2.1);
              setMeanJump(0.9);
              setCartelSignal(0);
              run({ region_name: 'Normal Hudud (Sinov)', max_jump_pct: 2.1, mean_jump_pct: 0.9, cartel_signal: 0 });
            }}
            className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800"
          >
            Preset: Normal
          </button>
          <button
            type="button"
            onClick={() => {
              setRegionName('Shok Hudud (Sinov)');
              setMaxJump(18.0);
              setMeanJump(6.5);
              setCartelSignal(3.5);
              run({ region_name: 'Shok Hudud (Sinov)', max_jump_pct: 18.0, mean_jump_pct: 6.5, cartel_signal: 3.5 });
            }}
            className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800"
          >
            Preset: Kritik shok
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 surface-subtle p-4">
        <div>
          <label className="block text-[11px] font-semibold text-zinc-500 mb-1">Hudud nomi</label>
          <input
            type="text"
            value={regionName}
            onChange={(e) => setRegionName(e.target.value)}
            className="w-full rounded-xl border border-zinc-200 dark:border-obsidian-700 px-3 py-2 text-xs font-semibold"
          />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-zinc-500 mb-1">Maks. mahsulot sakrashi (%)</label>
          <input
            type="number"
            step="0.5"
            value={maxJump}
            onChange={(e) => setMaxJump(e.target.value)}
            className="w-full rounded-xl border border-zinc-200 dark:border-obsidian-700 px-3 py-2 text-xs font-semibold num"
          />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-zinc-500 mb-1">O'rtacha savat o'sishi (%)</label>
          <input
            type="number"
            step="0.2"
            value={meanJump}
            onChange={(e) => setMeanJump(e.target.value)}
            className="w-full rounded-xl border border-zinc-200 dark:border-obsidian-700 px-3 py-2 text-xs font-semibold num"
          />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-zinc-500 mb-1">Kartel / shok signali (0–5)</label>
          <input
            type="number"
            step="0.5"
            min="0"
            max="5"
            value={cartelSignal}
            onChange={(e) => setCartelSignal(e.target.value)}
            className="w-full rounded-xl border border-zinc-200 dark:border-obsidian-700 px-3 py-2 text-xs font-semibold num"
          />
        </div>
      </div>

      <button
        type="button"
        disabled={loading}
        onClick={() => run()}
        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition"
      >
        <Play className="w-3.5 h-3.5" /> {loading ? 'Hisoblanmoqda...' : 'Isolation Forest da sinash'}
      </button>

      {err && <div className="p-3 rounded-xl bg-rose-50 text-xs text-rose-700">{err}</div>}

      {res && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 num">
            <div className="surface p-4">
              <div className="text-[11px] text-zinc-500">Anomaliya bali</div>
              <div className={`text-3xl font-extrabold mt-1 ${res.level === 'critical' ? 'text-rose-600' : res.level === 'elevated' ? 'text-amber-600' : 'text-emerald-600'}`}>
                {res.anomaly_score.toFixed(2)}
              </div>
            </div>
            <div className="surface p-4">
              <div className="text-[11px] text-zinc-500">O'rin (barcha hududlar ichida)</div>
              <div className="text-3xl font-extrabold text-zinc-950 dark:text-white mt-1">
                #{res.rank} <span className="text-sm font-medium text-zinc-400">/ {res.total_compared}</span>
              </div>
            </div>
            <div className="surface p-4 flex flex-col justify-center">
              <div className="text-[11px] text-zinc-500">Xulosa</div>
              <div className="text-xs font-extrabold text-zinc-900 dark:text-white mt-1">{res.verdict_uz}</div>
            </div>
          </div>

          <div className="surface p-4 h-64">
            <div className="text-[11px] font-semibold text-zinc-500 mb-2">
              Sizning sinov hududingiz (ko'k/qizil) vs 14 ta hudud Isolation Forest ballari
            </div>
            <ResponsiveContainer width="100%" height="88%">
              <BarChart data={res.comparison}>
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                <XAxis dataKey="name" tick={{ fontSize: 9 }} interval={0} angle={-22} textAnchor="end" height={48} />
                <YAxis domain={[0, 1]} tick={{ fontSize: 10 }} width={34} />
                <Tooltip />
                <Bar dataKey="score" name="Anomaly Score" radius={[4, 4, 0, 0]}>
                  {res.comparison.map((entry, idx) => (
                    <Cell
                      key={idx}
                      fill={entry.is_custom ? '#2563eb' : entry.score >= 0.75 ? '#e11d48' : '#94a3b8'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   WINDOW 2: DBSCAN (Cartel Clustering + 5-Factor ML/Stock Filter)
============================================================================ */
function DbscanWindow() {
  const [productCode, setProductCode] = useState('sugar');
  const [regionCode, setRegionCode] = useState('SAM');
  const [eps, setEps] = useState(1.5);
  const [minSamples, setMinSamples] = useState(4);
  const [stockDrop, setStockDrop] = useState(35);
  const [marketShare, setMarketShare] = useState(80);
  const [stores, setStores] = useState([
    { name: 'Sotuvchi A', pct_change: 17.8 },
    { name: 'Sotuvchi B', pct_change: 18.1 },
    { name: 'Sotuvchi C', pct_change: 18.0 },
    { name: 'Sotuvchi D', pct_change: 17.5 },
    { name: 'Mustaqil Sotuvchi E', pct_change: 1.4 },
    { name: 'Mustaqil Sotuvchi F', pct_change: 2.1 },
  ]);
  const [res, setRes] = useState(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');

  const run = async (customStores = null, customStock = null) => {
    setLoading(true);
    setErr('');
    try {
      const out = await api.runDbscanLab({
        product_code: productCode,
        region_code: regionCode,
        eps: Number(eps),
        min_samples: Number(minSamples),
        stock_drop_pct: Number(customStock ?? stockDrop),
        market_share_pct: Number(marketShare),
        stores: (customStores || stores).map((s) => ({ name: s.name, pct_change: Number(s.pct_change) })),
      });
      setRes(out);
    } catch (e) {
      setErr(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    run();
  }, []);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-extrabold text-zinc-950 dark:text-white">
            DBSCAN — Sinxron Narx Oshishi Klasterlash + SIAT ML &amp; Zaxira Tekshiruvi
          </h3>
          <p className="text-xs text-zinc-500">
            Sotuvchilarning bir kunlik narx oshish foizlarini tahrirlang — DBSCAN klasterlarni topadi va rasmiy SIAT ML prognozi bilan solishtiradi.
          </p>
        </div>
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={() => {
              const s = [
                { name: 'Sotuvchi A', pct_change: 17.8 },
                { name: 'Sotuvchi B', pct_change: 18.1 },
                { name: 'Sotuvchi C', pct_change: 18.0 },
                { name: 'Sotuvchi D', pct_change: 17.5 },
                { name: 'Mustaqil E', pct_change: 1.4 },
              ];
              setStores(s);
              setStockDrop(35);
              run(s, 35);
            }}
            className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800"
          >
            Preset: Kartel
          </button>
          <button
            type="button"
            onClick={() => {
              const s = [
                { name: 'Sotuvchi A', pct_change: 1.2 },
                { name: 'Sotuvchi B', pct_change: 4.5 },
                { name: 'Sotuvchi C', pct_change: 8.9 },
                { name: 'Sotuvchi D', pct_change: 13.4 },
                { name: 'Sotuvchi E', pct_change: -1.5 },
              ];
              setStores(s);
              setStockDrop(0);
              run(s, 0);
            }}
            className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800"
          >
            Preset: Tarqoq bozor
          </button>
        </div>
      </div>

      {/* Parameters */}
      <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5 surface-subtle p-3.5 text-xs">
        <div>
          <label className="block text-[10px] font-semibold text-zinc-500 mb-1">Mahsulot</label>
          <select value={productCode} onChange={(e) => setProductCode(e.target.value)} className="w-full rounded-lg border border-zinc-200 dark:border-obsidian-700 px-2 py-1.5 font-semibold">
            <option value="sugar">Shakar</option>
            <option value="beef">Mol go'shti</option>
            <option value="milk">Sut</option>
            <option value="oil">Yog'</option>
            <option value="flour">Un</option>
            <option value="rice">Guruch</option>
            <option value="eggs">Tuxum</option>
          </select>
        </div>
        <div>
          <label className="block text-[10px] font-semibold text-zinc-500 mb-1">Hudud</label>
          <select value={regionCode} onChange={(e) => setRegionCode(e.target.value)} className="w-full rounded-lg border border-zinc-200 dark:border-obsidian-700 px-2 py-1.5 font-semibold">
            <option value="SAM">Samarqand</option>
            <option value="TSH">Toshkent sh.</option>
            <option value="BUX">Buxoro</option>
            <option value="FAR">Farg'ona</option>
            <option value="AND">Andijon</option>
          </select>
        </div>
        <div>
          <label className="block text-[10px] font-semibold text-zinc-500 mb-1">eps (%)</label>
          <input type="number" step="0.1" value={eps} onChange={(e) => setEps(e.target.value)} className="w-full rounded-lg border border-zinc-200 dark:border-obsidian-700 px-2 py-1.5 font-semibold num" />
        </div>
        <div>
          <label className="block text-[10px] font-semibold text-zinc-500 mb-1">min_samples</label>
          <input type="number" min="2" max="15" value={minSamples} onChange={(e) => setMinSamples(e.target.value)} className="w-full rounded-lg border border-zinc-200 dark:border-obsidian-700 px-2 py-1.5 font-semibold num" />
        </div>
        <div>
          <label className="block text-[10px] font-semibold text-zinc-500 mb-1">Zaxira pasayishi (%)</label>
          <input type="number" min="0" max="100" value={stockDrop} onChange={(e) => setStockDrop(e.target.value)} className="w-full rounded-lg border border-zinc-200 dark:border-obsidian-700 px-2 py-1.5 font-semibold num" />
        </div>
        <div>
          <label className="block text-[10px] font-semibold text-zinc-500 mb-1">Bozor ulushi (%)</label>
          <input type="number" min="5" max="100" value={marketShare} onChange={(e) => setMarketShare(e.target.value)} className="w-full rounded-lg border border-zinc-200 dark:border-obsidian-700 px-2 py-1.5 font-semibold num" />
        </div>
      </div>

      {/* Editable Store List */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-6 surface p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-zinc-900 dark:text-white">Sotuvchilar narx o'zgarishi (%)</span>
            <button
              type="button"
              onClick={() => setStores([...stores, { name: `Sotuvchi ${stores.length + 1}`, pct_change: 18.0 }])}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-zinc-100 dark:bg-obsidian-800 text-[11px] font-bold text-zinc-700 dark:text-zinc-200"
            >
              <Plus className="w-3 h-3" /> Qo'shish
            </button>
          </div>
          <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
            {stores.map((st, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <input
                  type="text"
                  value={st.name}
                  onChange={(e) => {
                    const cp = [...stores];
                    cp[idx] = { ...cp[idx], name: e.target.value };
                    setStores(cp);
                  }}
                  className="flex-1 rounded-lg border border-zinc-200 dark:border-obsidian-700 px-2.5 py-1.5 text-xs"
                />
                <input
                  type="number"
                  step="0.1"
                  value={st.pct_change}
                  onChange={(e) => {
                    const cp = [...stores];
                    cp[idx] = { ...cp[idx], pct_change: e.target.value };
                    setStores(cp);
                  }}
                  className="w-24 rounded-lg border border-zinc-200 dark:border-obsidian-700 px-2.5 py-1.5 text-xs font-bold num"
                />
                <button
                  type="button"
                  onClick={() => setStores(stores.filter((_, i) => i !== idx))}
                  className="p-1.5 text-zinc-400 hover:text-rose-600"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => run()}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
          >
            <Play className="w-3.5 h-3.5" /> {loading ? 'Tekshirilmoqda...' : 'DBSCAN ni ishga tushirish'}
          </button>
        </div>

        {/* Results */}
        <div className="lg:col-span-6 surface p-4 space-y-3">
          <div className="text-xs font-bold text-zinc-900 dark:text-white">DBSCAN + SIAT ML Natijasi</div>
          {err && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-700 dark:text-rose-300">
              {err === 'Not Found' ? "API topilmadi (404). Backend serverni qayta ishga tushiring (Ctrl+C → .\\run.ps1)." : err}
            </div>
          )}
          {res && (
            <>
              <div className={`p-3 rounded-xl text-xs font-bold ${res.cartel_detected ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200 border border-rose-200 dark:border-rose-800' : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800'}`}>
                {res.cartel_detected
                  ? `${res.clusters_found} ta sinxron klaster aniqlandi! (SIAT ML kutilmasi: ${res.ml_benchmark?.expected_pct >= 0 ? '+' : ''}${res.ml_benchmark?.expected_pct}%)`
                  : `Sinxron kartel klasteri aniqlanmadi (barcha sotuvchilar mustaqil).`}
              </div>

              {res.clusters?.map((cl) => (
                <div key={cl.cluster_id} className="surface-subtle p-3 space-y-2 text-xs num">
                  <div className="flex items-center justify-between">
                    <span className="font-extrabold text-zinc-900 dark:text-white">
                      Klaster #{cl.cluster_id} · {cl.store_count} ta sotuvchi (+{cl.avg_pct}%)
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-rose-600 text-white font-extrabold">
                      {cl.precision_assessment.confidence_score}/100
                    </span>
                  </div>
                  <div className="text-[11px] font-semibold text-zinc-600 dark:text-zinc-300">
                    {cl.precision_assessment.verdict_label_uz}
                  </div>
                  <div className="text-[10px] text-zinc-500">
                    ML dan ortiqcha og'ish: <strong>+{cl.precision_assessment.excess_over_ml_pct} f.p.</strong> ·
                    Zaxira pasayishi: <strong>{cl.precision_assessment.stock_withholding_pct}%</strong>
                  </div>
                </div>
              ))}

              <div className="space-y-1 max-h-40 overflow-y-auto text-[11px] num">
                {res.labeled_stores?.map((ls, i) => (
                  <div key={i} className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-zinc-50 dark:bg-obsidian-850">
                    <span className="font-semibold text-zinc-800 dark:text-zinc-200">{ls.name} ({ls.pct_change >= 0 ? '+' : ''}{ls.pct_change}%)</span>
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${ls.cluster_id > 0 ? 'bg-rose-600 text-white' : 'bg-zinc-200 dark:bg-obsidian-700 text-zinc-700 dark:text-zinc-300'}`}>
                      {ls.status_uz}
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   WINDOW 3: LASSO FOOD PRICE PREDICTION (Real Serialized Official SIAT Model)
============================================================================ */
function LassoPriceWindow({ meta }) {
  const [product, setProduct] = useState('beef');
  const [region, setRegion] = useState('Samarkand');
  const [marketType, setMarketType] = useState('markets');
  const [horizon, setHorizon] = useState(1);
  const [originMonth, setOriginMonth] = useState(10);
  const [unit, setUnit] = useState('UZS/kg');
  const [currPrice, setCurrPrice] = useState(128142);
  const [lag1, setLag1] = useState(126416);
  const [lag3, setLag3] = useState(125346);
  const [lag6, setLag6] = useState(124095);
  const [lag12, setLag12] = useState(114492);
  const [usdRate, setUsdRate] = useState(12029);
  const [cpiLag1, setCpiLag1] = useState(100.8);
  const [res, setRes] = useState(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');

  const loadOfficialDefaults = async (p = product, r = region, m = marketType) => {
    try {
      const d = await api.getMlLabSeriesDefaults(p, r, m);
      setUnit(d.unit);
      setCurrPrice(d.current_price_uzs);
      setLag1(d.lag_1_month);
      setLag3(d.lag_3_months);
      setLag6(d.lag_6_months);
      setLag12(d.lag_12_months);
      setUsdRate(d.usd_uzs_rate);
      setCpiLag1(d.food_cpi_mom_lag1);
    } catch {
      // keep user-entered numbers
    }
  };

  const run = async () => {
    setLoading(true);
    setErr('');
    try {
      const out = await api.runLassoPriceLab({
        product,
        region,
        market_type: marketType,
        unit,
        horizon: Number(horizon),
        origin_month: Number(originMonth),
        origin_year: 2026,
        current_price_uzs: Number(currPrice),
        lag_1_month: Number(lag1),
        lag_2_months: Number(lag1),
        lag_3_months: Number(lag3),
        lag_6_months: Number(lag6),
        lag_12_months: Number(lag12),
        usd_uzs_rate: Number(usdRate),
        food_cpi_mom_lag1: Number(cpiLag1),
      });
      setRes(out);
    } catch (e) {
      setErr(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    run();
  }, []);

  const products = meta?.products?.length ? meta.products : ['beef', 'sugar', 'milk', 'potato', 'onion', 'rice', 'wheat_flour', 'vegetable_oil', 'eggs'];
  const regions = meta?.regions?.length ? meta.regions : ['Samarkand', 'Tashkent City', 'Bukhara', 'Fergana', 'Andijan', 'Republic of Uzbekistan'];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-extrabold text-zinc-950 dark:text-white">
            Lasso ML — Oziq-Ovqat Narxi Prognozi (Real `best_price_forecaster.joblib`)
          </h3>
          <p className="text-xs text-zinc-500">
            Istalgan mahsulot, hudud va narx tarixini kiriting — 233,625 ta rasmiy SIAT qatorida o'qitilgan Lasso modeli jonli prognoz beradi.
          </p>
        </div>
        <button
          type="button"
          onClick={() => loadOfficialDefaults(product, region, marketType)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-100 dark:bg-obsidian-800 text-xs font-bold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200/70"
        >
          <RefreshCw className="w-3.5 h-3.5" /> Rasmiy SIAT qiymatlarni to'ldirish
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 surface-subtle p-4 text-xs">
        <div>
          <label className="block text-[10px] font-semibold text-zinc-500 mb-1">Mahsulot (38 ta)</label>
          <select
            value={product}
            onChange={(e) => {
              setProduct(e.target.value);
              loadOfficialDefaults(e.target.value, region, marketType);
            }}
            className="w-full rounded-lg border border-zinc-200 dark:border-obsidian-700 px-2.5 py-1.5 font-semibold"
          >
            {products.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-[10px] font-semibold text-zinc-500 mb-1">Hudud (15 ta)</label>
          <select
            value={region}
            onChange={(e) => {
              setRegion(e.target.value);
              loadOfficialDefaults(product, e.target.value, marketType);
            }}
            className="w-full rounded-lg border border-zinc-200 dark:border-obsidian-700 px-2.5 py-1.5 font-semibold"
          >
            {regions.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-[10px] font-semibold text-zinc-500 mb-1">Gorizont</label>
          <select value={horizon} onChange={(e) => setHorizon(Number(e.target.value))} className="w-full rounded-lg border border-zinc-200 dark:border-obsidian-700 px-2.5 py-1.5 font-semibold">
            <option value={1}>+1 oy</option>
            <option value={2}>+2 oy</option>
            <option value={3}>+3 oy</option>
          </select>
        </div>
        <div>
          <label className="block text-[10px] font-semibold text-zinc-500 mb-1">Boshlang'ich oy (1–12)</label>
          <input type="number" min="1" max="12" value={originMonth} onChange={(e) => setOriginMonth(e.target.value)} className="w-full rounded-lg border border-zinc-200 dark:border-obsidian-700 px-2.5 py-1.5 font-semibold num" />
        </div>

        <div>
          <label className="block text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 mb-1">Joriy narx (so'm)</label>
          <input type="number" value={currPrice} onChange={(e) => setCurrPrice(e.target.value)} className="w-full rounded-lg border-2 border-emerald-400/70 px-2.5 py-1.5 font-extrabold num" />
        </div>
        <div>
          <label className="block text-[10px] font-semibold text-zinc-500 mb-1">1 oy oldin (lag_1)</label>
          <input type="number" value={lag1} onChange={(e) => setLag1(e.target.value)} className="w-full rounded-lg border border-zinc-200 dark:border-obsidian-700 px-2.5 py-1.5 font-semibold num" />
        </div>
        <div>
          <label className="block text-[10px] font-semibold text-zinc-500 mb-1">3 oy oldin (lag_3)</label>
          <input type="number" value={lag3} onChange={(e) => setLag3(e.target.value)} className="w-full rounded-lg border border-zinc-200 dark:border-obsidian-700 px-2.5 py-1.5 font-semibold num" />
        </div>
        <div>
          <label className="block text-[10px] font-semibold text-zinc-500 mb-1">6 oy oldin (lag_6)</label>
          <input type="number" value={lag6} onChange={(e) => setLag6(e.target.value)} className="w-full rounded-lg border border-zinc-200 dark:border-obsidian-700 px-2.5 py-1.5 font-semibold num" />
        </div>
        <div>
          <label className="block text-[10px] font-semibold text-zinc-500 mb-1">12 oy oldin (lag_12)</label>
          <input type="number" value={lag12} onChange={(e) => setLag12(e.target.value)} className="w-full rounded-lg border border-zinc-200 dark:border-obsidian-700 px-2.5 py-1.5 font-semibold num" />
        </div>
        <div>
          <label className="block text-[10px] font-semibold text-zinc-500 mb-1">USD/UZS kursi (CBU)</label>
          <input type="number" value={usdRate} onChange={(e) => setUsdRate(e.target.value)} className="w-full rounded-lg border border-zinc-200 dark:border-obsidian-700 px-2.5 py-1.5 font-semibold num" />
        </div>
        <div>
          <label className="block text-[10px] font-semibold text-zinc-500 mb-1">Oziq-ovqat INI (t-1)</label>
          <input type="number" step="0.1" value={cpiLag1} onChange={(e) => setCpiLag1(e.target.value)} className="w-full rounded-lg border border-zinc-200 dark:border-obsidian-700 px-2.5 py-1.5 font-semibold num" />
        </div>
        <div className="flex items-end">
          <button
            type="button"
            disabled={loading}
            onClick={run}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
          >
            <Play className="w-3.5 h-3.5" /> {loading ? 'Hisob...' : 'Prognoz qilish'}
          </button>
        </div>
      </div>

      {err && (
        <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-700 dark:text-rose-300">
          {err === 'Not Found' ? "API topilmadi (404). Backend serverni qayta ishga tushiring (Ctrl+C → .\\run.ps1)." : err}
        </div>
      )}

      {res && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 num">
          <div className="surface p-4 border-l-4 border-l-emerald-600">
            <div className="text-[11px] text-zinc-500">Prognoz narx (+{res.horizon} oy · {res.unit})</div>
            <div className="text-3xl font-extrabold text-zinc-950 dark:text-white mt-1">
              {formatUzs(res.predicted_price_uzs)}
            </div>
            <div className={`text-xs font-bold mt-1 ${res.expected_change_pct >= 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
              {res.delta_uzs >= 0 ? '+' : ''}{formatUzs(res.delta_uzs)} ({res.expected_change_pct >= 0 ? '+' : ''}{res.expected_change_pct}%)
            </div>
          </div>

          <div className="surface p-4">
            <div className="text-[11px] text-zinc-500">90% ishonch oralig'i</div>
            <div className="text-lg font-extrabold text-zinc-900 dark:text-white mt-2">
              {res.prediction_interval_90_uzs
                ? `${formatUzs(res.prediction_interval_90_uzs[0])} – ${formatUzs(res.prediction_interval_90_uzs[1])}`
                : '—'}
            </div>
            <div className="text-[10px] text-zinc-400 mt-1">Model: {res.model_name} (Test WAPE {res.test_metrics?.wape_pct}%, R² {res.test_metrics?.r2})</div>
          </div>

          <div className="surface p-4 text-xs space-y-1">
            <div className="text-[11px] font-bold text-zinc-500">Avtomatik hisoblangan xususiyatlar</div>
            <div className="flex justify-between"><span>Rolling mean (3m):</span><strong>{formatUzs(res.derived_features?.rolling_mean_3)}</strong></div>
            <div className="flex justify-between"><span>Rolling mean (12m):</span><strong>{formatUzs(res.derived_features?.rolling_mean_12)}</strong></div>
            <div className="flex justify-between"><span>6 oylik o'sish:</span><strong>{res.derived_features?.pct_change_6m}%</strong></div>
            <div className="flex justify-between"><span>12 oylik o'sish:</span><strong>{res.derived_features?.pct_change_12m}%</strong></div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   WINDOW 4: LASSO INFLATION PREDICTION (1–3 Month Trajectory & Shock Simulator)
============================================================================ */
function LassoInflationWindow({ meta }) {
  const [product, setProduct] = useState('sugar');
  const [region, setRegion] = useState('Samarkand');
  const [currPrice, setCurrPrice] = useState(14500);
  const [lag1, setLag1] = useState(14300);
  const [lag6, setLag6] = useState(13900);
  const [lag12, setLag12] = useState(13200);
  const [usdRate, setUsdRate] = useState(12029);
  const [usdShock, setUsdShock] = useState(0);
  const [cpiLag1, setCpiLag1] = useState(100.8);
  const [res, setRes] = useState(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');

  const loadDefaults = async (p = product, r = region) => {
    try {
      const d = await api.getMlLabSeriesDefaults(p, r, 'markets');
      setCurrPrice(d.current_price_uzs);
      setLag1(d.lag_1_month);
      setLag6(d.lag_6_months);
      setLag12(d.lag_12_months);
      setUsdRate(d.usd_uzs_rate);
      setCpiLag1(d.food_cpi_mom_lag1);
    } catch {
      // keep manual values
    }
  };

  const run = async () => {
    setLoading(true);
    setErr('');
    try {
      const out = await api.runLassoInflationLab({
        product,
        region,
        market_type: 'markets',
        origin_month: 10,
        origin_year: 2026,
        current_price_uzs: Number(currPrice),
        lag_1_month: Number(lag1),
        lag_3_months: Number(lag1),
        lag_6_months: Number(lag6),
        lag_12_months: Number(lag12),
        usd_uzs_rate: Number(usdRate),
        usd_shock_pct: Number(usdShock),
        food_cpi_mom_lag1: Number(cpiLag1),
      });
      setRes(out);
    } catch (e) {
      setErr(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    run();
  }, []);

  const products = meta?.products?.length ? meta.products : ['sugar', 'beef', 'milk', 'potato', 'onion', 'rice', 'wheat_flour', 'vegetable_oil', 'eggs'];
  const regions = meta?.regions?.length ? meta.regions : ['Samarkand', 'Tashkent City', 'Bukhara', 'Fergana', 'Andijan', 'Republic of Uzbekistan'];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-extrabold text-zinc-950 dark:text-white">
            Lasso ML — 1–3 Oylik Oziq-Ovqat Inflyatsiyasi Prognozi va Ssenariy Sinovi
          </h3>
          <p className="text-xs text-zinc-500">
            Joriy narx, o'tgan davr narxlari va valyuta/INI parametrlarini o'zgartirib 1, 2 va 3 oylik inflyatsiya (%) hamda yilliklashtirilgan sur'atni tekshiring.
          </p>
        </div>
        <button
          type="button"
          onClick={() => loadDefaults(product, region)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-100 dark:bg-obsidian-800 text-xs font-bold text-zinc-700 dark:text-zinc-200"
        >
          <RefreshCw className="w-3.5 h-3.5" /> Rasmiy SIAT qiymatlar
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 surface-subtle p-4 text-xs">
        <div>
          <label className="block text-[10px] font-semibold text-zinc-500 mb-1">Mahsulot</label>
          <select
            value={product}
            onChange={(e) => {
              setProduct(e.target.value);
              loadDefaults(e.target.value, region);
            }}
            className="w-full rounded-lg border border-zinc-200 dark:border-obsidian-700 px-2.5 py-1.5 font-semibold"
          >
            {products.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-[10px] font-semibold text-zinc-500 mb-1">Hudud</label>
          <select
            value={region}
            onChange={(e) => {
              setRegion(e.target.value);
              loadDefaults(product, e.target.value);
            }}
            className="w-full rounded-lg border border-zinc-200 dark:border-obsidian-700 px-2.5 py-1.5 font-semibold"
          >
            {regions.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 mb-1">Joriy narx (so'm)</label>
          <input type="number" value={currPrice} onChange={(e) => setCurrPrice(e.target.value)} className="w-full rounded-lg border-2 border-emerald-400/70 px-2.5 py-1.5 font-extrabold num" />
        </div>
        <div>
          <label className="block text-[10px] font-semibold text-zinc-500 mb-1">1 oy oldin (so'm)</label>
          <input type="number" value={lag1} onChange={(e) => setLag1(e.target.value)} className="w-full rounded-lg border border-zinc-200 dark:border-obsidian-700 px-2.5 py-1.5 font-semibold num" />
        </div>
        <div>
          <label className="block text-[10px] font-semibold text-zinc-500 mb-1">6 oy oldin (so'm)</label>
          <input type="number" value={lag6} onChange={(e) => setLag6(e.target.value)} className="w-full rounded-lg border border-zinc-200 dark:border-obsidian-700 px-2.5 py-1.5 font-semibold num" />
        </div>
        <div>
          <label className="block text-[10px] font-semibold text-zinc-500 mb-1">12 oy oldin (so'm)</label>
          <input type="number" value={lag12} onChange={(e) => setLag12(e.target.value)} className="w-full rounded-lg border border-zinc-200 dark:border-obsidian-700 px-2.5 py-1.5 font-semibold num" />
        </div>
        <div>
          <label className="block text-[10px] font-semibold text-zinc-500 mb-1">USD/UZS shok: {usdShock >= 0 ? '+' : ''}{usdShock}%</label>
          <input type="range" min="-10" max="30" step="1" value={usdShock} onChange={(e) => setUsdShock(Number(e.target.value))} className="w-full accent-emerald-600 mt-1.5" />
        </div>
        <div className="flex items-end">
          <button
            type="button"
            disabled={loading}
            onClick={run}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
          >
            <Play className="w-3.5 h-3.5" /> {loading ? 'Hisob...' : 'Inflyatsiyani hisoblash'}
          </button>
        </div>
      </div>

      {res && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 num">
            {res.horizons.map((h) => (
              <div key={h.horizon} className="surface p-4 space-y-1">
                <div className="text-[11px] text-zinc-500 font-semibold">{h.label}</div>
                <div className={`text-2xl font-extrabold ${h.inflation_pct >= 4 ? 'text-rose-600' : h.inflation_pct >= 2 ? 'text-amber-600' : 'text-emerald-600'}`}>
                  {h.inflation_pct >= 0 ? '+' : ''}{h.inflation_pct}%
                </div>
                <div className="text-xs font-bold text-zinc-800 dark:text-zinc-200">{formatUzs(h.predicted_price_uzs)}</div>
                <div className="text-[10px] text-zinc-400">Yilliklashtirilgan: {h.annualized_inflation_pct >= 0 ? '+' : ''}{h.annualized_inflation_pct}%</div>
              </div>
            ))}
          </div>

          <div className="surface p-4 h-52">
            <div className="flex items-center justify-between mb-2 text-xs">
              <span className="font-bold text-zinc-900 dark:text-white">Inflyatsiya trayektoriyasi ({res.product} · {res.region})</span>
              <span className="font-semibold text-emerald-700 dark:text-emerald-400">{res.overall_risk_uz}</span>
            </div>
            <ResponsiveContainer width="100%" height="84%">
              <BarChart data={res.horizons}>
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} unit="%" width={44} />
                <Tooltip formatter={(v) => [`${v}%`, 'Kutilayotgan inflyatsiya']} />
                <Bar dataKey="inflation_pct" radius={[6, 6, 0, 0]}>
                  {res.horizons.map((h, i) => (
                    <Cell key={i} fill={h.inflation_pct >= 4 ? '#e11d48' : h.inflation_pct >= 2 ? '#d97706' : '#059669'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   WINDOW 5: FAKE / POTENTIALLY MISLEADING DISCOUNT DETECTOR (Custom Simulator)
============================================================================ */
function FakeDiscountWindow() {
  const [productName, setProductName] = useState('Noutbuk ProBook 15');
  const [currency, setCurrency] = useState('USD');
  const [windowDays, setWindowDays] = useState(30);
  const [normalPrice, setNormalPrice] = useState(800);
  const [prePromoPrice, setPrePromoPrice] = useState(1000);
  const [spikeDaysBefore, setSpikeDaysBefore] = useState(4);
  const [advPrevPrice, setAdvPrevPrice] = useState(1000);
  const [promoPrice, setPromoPrice] = useState(800);
  const [res, setRes] = useState(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');

  const run = async (overrides = null) => {
    setLoading(true);
    setErr('');
    try {
      const payload = overrides || {
        product_name: productName,
        currency,
        window_days: Number(windowDays),
        normal_price: Number(normalPrice),
        pre_promo_inflated_price: Number(prePromoPrice),
        spike_days_before_promo: Number(spikeDaysBefore),
        advertised_prev_price: Number(advPrevPrice),
        current_promo_price: Number(promoPrice),
      };
      const out = await api.runFakeDiscountLab(payload);
      setRes(out);
    } catch (e) {
      setErr(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    run();
  }, []);

  const fmtVal = (v) =>
    currency === 'USD'
      ? `$${Number(v || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })}`
      : `${Math.round(Number(v || 0)).toLocaleString('ru-RU')} so'm`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-extrabold text-zinc-950 dark:text-white">
            Chegirma Auditi — Tarixiy Narx Asosida Ehtimoliy Chalg'ituvchi Chegirmani Aniqlash
          </h3>
          <p className="text-xs text-zinc-500">
            Odatiy narx, aksiyadan oldingi oshirilgan narx va aksiya narxini kiriting — tizim {windowDays}-kunlik eng past narx bilan solishtirib dalillarni hisoblaydi.
          </p>
        </div>
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={() => {
              setProductName('Noutbuk ProBook 15');
              setCurrency('USD');
              setWindowDays(30);
              setNormalPrice(800);
              setPrePromoPrice(1000);
              setSpikeDaysBefore(4);
              setAdvPrevPrice(1000);
              setPromoPrice(800);
              run({
                product_name: 'Noutbuk ProBook 15',
                currency: 'USD',
                window_days: 30,
                normal_price: 800,
                pre_promo_inflated_price: 1000,
                spike_days_before_promo: 4,
                advertised_prev_price: 1000,
                current_promo_price: 800,
              });
            }}
            className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800"
          >
            Preset: Soxta 20% ($800→$1000→$800)
          </button>
          <button
            type="button"
            onClick={() => {
              setProductName('Guruch 5 kg (Haqiqiy chegirma)');
              setCurrency('UZS');
              setWindowDays(30);
              setNormalPrice(95000);
              setPrePromoPrice(95000);
              setSpikeDaysBefore(0);
              setAdvPrevPrice(95000);
              setPromoPrice(80750);
              run({
                product_name: 'Guruch 5 kg (Haqiqiy chegirma)',
                currency: 'UZS',
                window_days: 30,
                normal_price: 95000,
                pre_promo_inflated_price: 95000,
                spike_days_before_promo: 0,
                advertised_prev_price: 95000,
                current_promo_price: 80750,
              });
            }}
            className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800"
          >
            Preset: Haqiqiy -15%
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 surface-subtle p-4 text-xs">
        <div>
          <label className="block text-[10px] font-semibold text-zinc-500 mb-1">Mahsulot nomi</label>
          <input type="text" value={productName} onChange={(e) => setProductName(e.target.value)} className="w-full rounded-lg border border-zinc-200 dark:border-obsidian-700 px-2.5 py-1.5 font-semibold" />
        </div>
        <div>
          <label className="block text-[10px] font-semibold text-zinc-500 mb-1">Valyuta</label>
          <select value={currency} onChange={(e) => setCurrency(e.target.value)} className="w-full rounded-lg border border-zinc-200 dark:border-obsidian-700 px-2.5 py-1.5 font-semibold">
            <option value="USD">USD ($)</option>
            <option value="UZS">UZS (so'm)</option>
          </select>
        </div>
        <div>
          <label className="block text-[10px] font-semibold text-zinc-500 mb-1">Tahlil oynasi (kun)</label>
          <input type="number" min="7" max="180" value={windowDays} onChange={(e) => setWindowDays(e.target.value)} className="w-full rounded-lg border border-zinc-200 dark:border-obsidian-700 px-2.5 py-1.5 font-semibold num" />
        </div>
        <div>
          <label className="block text-[10px] font-semibold text-zinc-500 mb-1">Oshirish (aksiyadan necha kun oldin)</label>
          <input type="number" min="0" max="29" value={spikeDaysBefore} onChange={(e) => setSpikeDaysBefore(e.target.value)} className="w-full rounded-lg border border-zinc-200 dark:border-obsidian-700 px-2.5 py-1.5 font-semibold num" />
        </div>
        <div>
          <label className="block text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 mb-1">Odatiy tarixiy narx</label>
          <input type="number" value={normalPrice} onChange={(e) => setNormalPrice(e.target.value)} className="w-full rounded-lg border-2 border-emerald-400/70 px-2.5 py-1.5 font-extrabold num" />
        </div>
        <div>
          <label className="block text-[10px] font-semibold text-rose-600 mb-1">Aksiyadan oldin ko'tarilgan narx</label>
          <input
            type="number"
            value={prePromoPrice}
            onChange={(e) => {
              setPrePromoPrice(e.target.value);
              setAdvPrevPrice(e.target.value);
            }}
            className="w-full rounded-lg border border-rose-300 dark:border-rose-800 px-2.5 py-1.5 font-bold num"
          />
        </div>
        <div>
          <label className="block text-[10px] font-semibold text-zinc-500 mb-1">Reklama "eski narx"</label>
          <input type="number" value={advPrevPrice} onChange={(e) => setAdvPrevPrice(e.target.value)} className="w-full rounded-lg border border-zinc-200 dark:border-obsidian-700 px-2.5 py-1.5 font-semibold num" />
        </div>
        <div>
          <label className="block text-[10px] font-semibold text-zinc-500 mb-1">Hozirgi aksiya narxi</label>
          <input type="number" value={promoPrice} onChange={(e) => setPromoPrice(e.target.value)} className="w-full rounded-lg border border-zinc-200 dark:border-obsidian-700 px-2.5 py-1.5 font-extrabold num" />
        </div>
      </div>

      <button
        type="button"
        disabled={loading}
        onClick={() => run()}
        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm"
      >
        <Play className="w-3.5 h-3.5" /> {loading ? 'Tahlil qilinmoqda...' : 'Chegirmani tarixiy dalil bilan tekshirish'}
      </button>

      {err && (
        <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-700 dark:text-rose-300">
          {err === 'Not Found' ? "API topilmadi (404). Backend serverni qayta ishga tushiring (Ctrl+C → .\\run.ps1)." : err}
        </div>
      )}

      {res && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 num">
            <div className="surface p-3.5">
              <div className="text-[10px] text-zinc-500 uppercase font-semibold">Xulosa</div>
              <div className={`text-xs font-extrabold mt-1 ${res.status === 'potentially_misleading' ? 'text-rose-600' : res.status === 'needs_verification' ? 'text-amber-600' : 'text-emerald-600'}`}>
                {res.status_label_uz}
              </div>
            </div>
            <div className="surface p-3.5">
              <div className="text-[10px] text-zinc-500 uppercase font-semibold">Reklama chegirmasi</div>
              <div className="text-2xl font-extrabold text-zinc-950 dark:text-white mt-0.5">-{res.metrics.advertised_discount_pct}%</div>
            </div>
            <div className="surface p-3.5">
              <div className="text-[10px] text-zinc-500 uppercase font-semibold">Haqiqiy chegirma</div>
              <div className={`text-2xl font-extrabold mt-0.5 ${res.metrics.discount_gap_pp >= 10 ? 'text-rose-600' : 'text-emerald-600'}`}>
                {res.metrics.evidence_based_discount_pct >= 0 ? `-${res.metrics.evidence_based_discount_pct}%` : `+${Math.abs(res.metrics.evidence_based_discount_pct)}%`}
              </div>
            </div>
            <div className="surface p-3.5">
              <div className="text-[10px] text-zinc-500 uppercase font-semibold">Farq (Og'ish)</div>
              <div className={`text-2xl font-extrabold mt-0.5 ${res.metrics.discount_gap_pp >= 10 ? 'text-rose-600' : 'text-emerald-600'}`}>
                +{res.metrics.discount_gap_pp} f.p.
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7 surface p-3.5 h-56">
              <div className="text-[11px] font-bold text-zinc-500 mb-1.5">
                Tarixiy narx grafigi (Yashil chiziq: {res.reference_window_days}-kunlik eng past narx {fmtVal(res.metrics.lowest_prior_price)})
              </div>
              <ResponsiveContainer width="100%" height="86%">
                <LineChart data={res.chart_series}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                  <XAxis dataKey="date" tick={{ fontSize: 10 }} tickFormatter={(d) => d.slice(5)} />
                  <YAxis domain={['auto', 'auto']} tick={{ fontSize: 10 }} width={58} />
                  <Tooltip formatter={(v) => [fmtVal(v), 'Narx']} />
                  <ReferenceLine y={res.metrics.lowest_prior_price} stroke="#059669" strokeDasharray="5 5" />
                  <ReferenceLine y={res.metrics.advertised_prev_price} stroke="#e11d48" strokeDasharray="3 3" />
                  <Line type="stepAfter" dataKey="price" stroke="#2563eb" strokeWidth={2.4} dot={{ r: 2.5 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>

            <div className="lg:col-span-5 surface p-3.5 space-y-2 text-xs">
              {res.inspector_qa?.map((qa, idx) => (
                <div key={idx} className="pb-2 border-b last:border-b-0 border-zinc-100 dark:border-obsidian-800">
                  <div className="font-bold text-zinc-900 dark:text-white">{qa.question_uz}</div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">{qa.answer_uz}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
