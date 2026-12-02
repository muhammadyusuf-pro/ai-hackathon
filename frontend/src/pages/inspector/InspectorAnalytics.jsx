import React, { useEffect, useState } from 'react';
import {
  TrendingUp,
  Flame,
  Network,
  Send,
  CheckCircle2,
  ShieldCheck,
  Activity,
  AlertOctagon,
  Crown,
  MessageSquareWarning,
  Download,
  MapPin,
  ExternalLink,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Cell,
  Legend,
} from 'recharts';
import { api } from '../../api/client';
import { formatUzs } from '../../constants/uzbekistan';

function anomalyTileCls(score) {
  if (score >= 0.75) {
    return 'bg-rose-600 text-white border-rose-700 ring-2 ring-rose-400/70';
  }
  if (score >= 0.58) {
    return 'bg-amber-100 text-amber-950 border-amber-400 dark:bg-amber-900/60 dark:text-amber-100 dark:border-amber-600';
  }
  return 'bg-emerald-50 text-emerald-950 border-emerald-300 dark:bg-emerald-950/50 dark:text-emerald-100 dark:border-emerald-800';
}

function heatCellCls(pct) {
  if (pct >= 8) return 'bg-rose-600 text-white font-extrabold';
  if (pct >= 4) return 'bg-rose-200 text-rose-950 font-bold dark:bg-rose-900/70 dark:text-rose-100';
  if (pct >= 1.5) return 'bg-amber-100 text-amber-900 dark:bg-amber-900/50 dark:text-amber-100';
  if (pct <= -1) return 'bg-emerald-100 text-emerald-900 dark:bg-emerald-900/50 dark:text-emerald-100';
  return 'bg-slate-50 text-slate-700 dark:bg-slate-800 dark:text-slate-300';
}

export default function InspectorAnalytics() {
  const [data, setData] = useState(null);
  const [selectedRegionCode, setSelectedRegionCode] = useState('SAM');
  const [sendingKey, setSendingKey] = useState('');
  const [alertFeedback, setAlertFeedback] = useState('');
  const [exporting, setExporting] = useState(false);

  const load = () => {
    api.getInspectorAnalytics().then(setData).catch(console.error);
  };

  useEffect(() => {
    load();
  }, []);

  const handleSendShortage = async (sig) => {
    const key = `${sig.region_code}-${sig.product_code}`;
    setSendingKey(key);
    setAlertFeedback('');
    try {
      const res = await api.sendShortageAlert(sig.region_code, sig.product_code);
      setAlertFeedback(`Yuborildi: ${res.demand_signal_uz}`);
      load();
    } catch (e) {
      setAlertFeedback(e.message);
    } finally {
      setSendingKey('');
    }
  };

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      const csv = await api.downloadAnalyticsCsv();
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `mizan_narxstat_${data?.latest_month || '2026'}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      alert(e.message);
    } finally {
      setExporting(false);
    }
  };

  if (!data) return <div className="p-6 text-sm text-slate-500">Qo'mita analitikasi yuklanmoqda...</div>;

  const kpis = data.executive_kpis;
  const cartel = data.samarkand_cartel;
  const laspeyres = data.laspeyres;

  // Build 3 x 6 schematic Isolation Forest tile grid
  const grid = Array.from({ length: 3 }, () => Array.from({ length: 6 }, () => null));
  for (const r of data.anomaly_regions || []) {
    if (r.tile_row >= 0 && r.tile_row < 3 && r.tile_col >= 0 && r.tile_col < 6) {
      grid[r.tile_row][r.tile_col] = r;
    }
  }
  const drillRegion =
    (data.anomaly_regions || []).find((r) => r.code === selectedRegionCode) ||
    (data.anomaly_regions || [])[0];

  return (
    <div className="space-y-5 animate-fade-slide">
      {/* Top Action Bar + Open Data Export (narx.stat.uz style) */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
            Raqobat Qo'mitasi — Makro-Narx, Anomaliya va Kartel Nazorati
          </h2>
          <p className="text-xs text-slate-500">
            Laspeyres CPI indeksi, Isolation Forest anomaliyalari, Samarqand kartel detektori va narx.stat.uz ochiq ma'lumotlari
          </p>
        </div>
        <button
          type="button"
          disabled={exporting}
          onClick={handleExportCsv}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-emerald-600 text-white text-xs font-bold hover:opacity-90 shadow-sm"
        >
          <Download className="w-4 h-4" />
          {exporting ? 'Yuklanmoqda...' : 'Ochiq ma\'lumotlar CSV (narx.stat.uz)'}
        </button>
      </div>

      {/* 1. 5 Executive KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm mizan-card">
          <div className="text-[11px] font-semibold text-slate-500 flex items-center gap-1.5">
            <Activity className="w-4 h-4 text-indigo-600" /> Laspeyres indeksi
          </div>
          <div className="text-2xl font-black text-slate-900 mt-1">{kpis.laspeyres_index}</div>
          <div className="text-xs font-bold text-rose-600 mt-0.5">
            {kpis.laspeyres_change_pct >= 0 ? '+' : ''}
            {kpis.laspeyres_change_pct}% (30 kun)
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-rose-200 dark:border-rose-900 p-4 shadow-sm mizan-card">
          <div className="text-[11px] font-semibold text-slate-500 flex items-center gap-1.5">
            <AlertOctagon className="w-4 h-4 text-rose-600" /> Faol anomaliyalar
          </div>
          <div className="text-2xl font-black text-rose-600 mt-1">{kpis.active_anomalies}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Isolation Forest ≥ 0.65</div>
        </div>

        <div className="bg-white rounded-2xl border border-rose-200 dark:border-rose-900 p-4 shadow-sm mizan-card">
          <div className="text-[11px] font-semibold text-slate-500 flex items-center gap-1.5">
            <Network className="w-4 h-4 text-rose-600" /> Kartel signallari
          </div>
          <div className="text-2xl font-black text-rose-600 mt-1">{kpis.cartel_signals}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Ulgurji + chakana</div>
        </div>

        <div className="bg-white rounded-2xl border border-amber-200 dark:border-amber-900 p-4 shadow-sm mizan-card">
          <div className="text-[11px] font-semibold text-slate-500 flex items-center gap-1.5">
            <MessageSquareWarning className="w-4 h-4 text-amber-600" /> Yangi shikoyatlar
          </div>
          <div className="text-2xl font-black text-amber-600 mt-1">{kpis.new_complaints}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Ko'rib chiqishda</div>
        </div>

        <div className="bg-white rounded-2xl border border-indigo-200 dark:border-indigo-900 p-4 shadow-sm mizan-card col-span-2 sm:col-span-1">
          <div className="text-[11px] font-semibold text-slate-500 flex items-center gap-1.5">
            <Crown className="w-4 h-4 text-indigo-600" /> Ustun mavqe xavfi
          </div>
          <div className="text-2xl font-black text-indigo-600 mt-1">{kpis.dominance_risks}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Samarqand: 86% ulush</div>
        </div>
      </div>

      {/* 2. PLANTED CARTEL DETECTOR: 4 Samarkand Sugar Wholesalers (+18%, 86% share, 0.98 corr) vs Control Seller */}
      <div className="bg-white rounded-2xl border-2 border-rose-300 dark:border-rose-800 p-4 sm:p-5 shadow-md space-y-4 mizan-card">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-extrabold uppercase tracking-wide mb-1">
              🚨 Yuqori ehtimolli kartel — {cartel.case_code}
            </div>
            <h3 className="font-extrabold text-slate-900 text-base sm:text-lg">{cartel.title_uz}</h3>
            <p className="text-xs text-slate-600 mt-0.5">{cartel.summary_uz}</p>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            <div className="px-3 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-center">
              <div className="text-[10px] text-rose-700 dark:text-rose-300 font-semibold">Birgalikdagi ulush</div>
              <div className="text-xl font-black text-rose-600">{cartel.combined_market_share_pct}%</div>
            </div>
            <div className="px-3 py-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-center">
              <div className="text-[10px] text-indigo-700 dark:text-indigo-300 font-semibold">Korrelyatsiya</div>
              <div className="text-xl font-black text-indigo-600">{cartel.correlation}</div>
            </div>
            <div className="px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-center">
              <div className="text-[10px] text-emerald-700 dark:text-emerald-300 font-semibold">Nazorat sotuvchisi</div>
              <div className="text-xl font-black text-emerald-600">+{cartel.control_jump_pct}%</div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
          {/* Multi-line 14-day price trajectory chart */}
          <div className="lg:col-span-7 h-64 w-full bg-slate-50 rounded-xl p-3 border border-slate-200">
            <div className="text-[11px] font-bold text-slate-600 mb-1">
              14 kunlik ulgurji shakar narxi dinamikasi (4 ta kartel sotuvchisi vs Nazorat sotuvchisi)
            </div>
            <ResponsiveContainer width="100%" height="90%">
              <LineChart data={cartel.daily_series}>
                <CartesianGrid strokeDasharray="3 3" stroke="#cbd5e1" opacity={0.4} />
                <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                <YAxis domain={[11500, 14800]} tick={{ fontSize: 10 }} width={46} />
                <Tooltip formatter={(v) => formatUzs(v)} />
                <Legend wrapperStyle={{ fontSize: '10px' }} />
                <Line type="monotone" dataKey="SAM-W1" name="Samarqand Shakar (26%)" stroke="#e11d48" strokeWidth={2.5} dot={false} />
                <Line type="monotone" dataKey="SAM-W2" name="Registon Agro (23%)" stroke="#f43f5e" strokeWidth={2.2} dot={false} />
                <Line type="monotone" dataKey="SAM-W3" name="Zarafshon Distr. (20%)" stroke="#be123c" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="SAM-W4" name="Afrosiyob (17%)" stroke="#fb7185" strokeWidth={2} dot={false} />
                <Line
                  type="monotone"
                  dataKey="SAM-CTRL"
                  name="Halol Ulgurji — Nazorat (14%)"
                  stroke="#059669"
                  strokeWidth={3}
                  strokeDasharray="6 4"
                  dot={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>

          {/* 5 Wholesalers Table */}
          <div className="lg:col-span-5 space-y-2">
            {cartel.sellers.map((s) => (
              <div
                key={s.id}
                className={`rounded-xl border p-2.5 text-xs flex items-center justify-between gap-2 ${
                  s.role === 'cartel'
                    ? 'bg-rose-50/70 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800'
                    : 'bg-emerald-50/80 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-700'
                }`}
              >
                <div className="min-w-0">
                  <div className="font-bold text-slate-900 truncate">{s.name}</div>
                  <div className="text-[10px] text-slate-500">
                    STIR: <span className="font-mono">{s.tax_id}</span> • Bozor ulushi: <strong>{s.market_share_pct}%</strong>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="font-mono text-[11px] text-slate-600">
                    {formatUzs(s.old_price_uzs)} → <strong>{formatUzs(s.new_price_uzs)}</strong>
                  </div>
                  <span
                    className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                      s.role === 'cartel' ? 'bg-rose-600 text-white' : 'bg-emerald-600 text-white'
                    }`}
                  >
                    {s.role === 'cartel' ? `+${s.pct_jump}% KARTEL` : `+${s.pct_jump}% NAZORAT`}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 3. Isolation Forest 14-Region Anomaly Tile Map + Interactive Region Drill-Down */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm space-y-4 mizan-card">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-bold text-slate-900 text-base">
              Hududiy Anomaliya Xaritasi — Isolation Forest (hududni bosing: drill-down)
            </h3>
            <p className="text-xs text-slate-500">
              Har bir viloyat Isolation Forest anomaliya bali (0.00–1.00) bo'yicha ranglangan. Hududni tanlab, barcha mahsulotlar va eng arzon manzillarni ko'ring.
            </p>
          </div>
          <div className="flex items-center gap-2 text-[11px] text-slate-600">
            <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-emerald-400" /> Normal (&lt;0.58)</span>
            <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-amber-400" /> Ehtiyot (0.58–0.74)</span>
            <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-rose-600" /> Anomaliya (≥0.75)</span>
          </div>
        </div>

        <div className="overflow-x-auto pb-1">
          <div className="grid grid-cols-6 gap-2 min-w-[620px]">
            {grid.flatMap((row, rIdx) =>
              row.map((rg, cIdx) => {
                if (!rg) return <div key={`empty-${rIdx}-${cIdx}`} />;
                const selected = drillRegion?.code === rg.code;
                return (
                  <button
                    key={rg.code}
                    type="button"
                    onClick={() => setSelectedRegionCode(rg.code)}
                    className={`text-left rounded-xl border p-2.5 transition-all hover:scale-[1.02] ${anomalyTileCls(
                      rg.anomaly_score
                    )} ${selected ? 'ring-4 ring-indigo-500 ring-offset-1 dark:ring-offset-slate-900' : ''}`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[11px] font-bold truncate">{rg.name_uz}</span>
                      <span className="text-[10px] font-mono opacity-80">{rg.code}</span>
                    </div>
                    <div className="text-lg font-black mt-0.5">{rg.anomaly_score.toFixed(2)}</div>
                    <div className="text-[10px] truncate opacity-90">{rg.top_driver_uz}</div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Region Drill-Down Panel (NarxStat min/avg/max + Cheapest Location per Product) */}
        {drillRegion && (
          <div className="rounded-2xl border border-indigo-200 dark:border-indigo-800 bg-slate-50 p-4 space-y-3 animate-scale-in">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold text-indigo-600 uppercase">Hududiy Drill-Down • {drillRegion.name_uz}</div>
                <div className="text-sm font-extrabold text-slate-900">
                  Isolation Forest bali: <span className="text-rose-600">{drillRegion.anomaly_score.toFixed(2)}</span> • Asosiy omil: {drillRegion.top_driver_uz}
                </div>
              </div>
              {drillRegion.has_cartel_signal && (
                <span className="px-2.5 py-1 rounded-full bg-rose-600 text-white text-[11px] font-bold">
                  ⚠️ Kartel signali qayd etilgan
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {(drillRegion.products || []).map((p) => (
                <div key={p.product_code} className="bg-white rounded-xl border border-slate-200 p-3 text-xs space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-900">
                      {p.icon} {p.product_name_uz}
                    </span>
                    <span className={`font-bold text-[11px] ${p.pct_change_30d >= 6 ? 'text-rose-600' : 'text-emerald-600'}`}>
                      {p.pct_change_30d > 0 ? '+' : ''}
                      {p.pct_change_30d}%
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-600 flex justify-between">
                    <span>Min: <strong className="text-emerald-600">{formatUzs(p.min_price_uzs)}</strong></span>
                    <span>O'rt: <strong>{formatUzs(p.avg_price_uzs)}</strong></span>
                  </div>
                  <div className="pt-1 border-t border-slate-100 text-[10px] text-slate-500">
                    <div className="flex items-center gap-1 font-semibold text-slate-700 truncate">
                      <MapPin className="w-3 h-3 text-emerald-600 shrink-0" /> {p.cheapest_store_name}
                    </div>
                    <div className="flex gap-2 mt-1">
                      <a href={p.yandex_maps_url} target="_blank" rel="noreferrer" className="text-amber-600 hover:underline inline-flex items-center gap-0.5 font-semibold">
                        Yandex <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                      <a href={p.google_maps_url} target="_blank" rel="noreferrer" className="text-blue-600 hover:underline inline-flex items-center gap-0.5 font-semibold">
                        Google <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 4. Daily Laspeyres Price Index Chart (30 Days) + Top Contributors */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm mizan-card">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                <Activity className="w-4 h-4 text-indigo-600" /> Kunlik Laspeyres Narx Indeksi (30 kun)
              </h3>
              <p className="text-[11px] text-slate-500">{laspeyres.base_label} • Iste'mol savati bo'yicha vaznli indeks</p>
            </div>
            <span className="px-2.5 py-1 rounded-xl bg-indigo-100 dark:bg-indigo-900/60 text-indigo-800 dark:text-indigo-200 text-xs font-extrabold">
              Joriy: {laspeyres.latest_index} (+{laspeyres.change_30d_pct}%)
            </span>
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={laspeyres.daily_series}>
                <defs>
                  <linearGradient id="laspeyresGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#4f46e5" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#4f46e5" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#cbd5e1" opacity={0.4} />
                <XAxis dataKey="date" tick={{ fontSize: 10 }} interval={4} />
                <YAxis domain={['dataMin - 0.5', 'dataMax + 0.5']} tick={{ fontSize: 10 }} width={40} />
                <Tooltip formatter={(v) => [v, 'Laspeyres indeksi']} />
                <Area type="monotone" dataKey="index" stroke="#4f46e5" strokeWidth={2.5} fill="url(#laspeyresGrad)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Top Contributors to Laspeyres Index */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm space-y-2.5 mizan-card">
          <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-rose-600" /> Indeks o'sishiga asosiy hissa qo'shuvchilar
          </h3>
          <div className="space-y-2">
            {laspeyres.top_contributors.map((c) => (
              <div key={c.product_code} className="flex items-center justify-between gap-2 p-2 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                <div className="flex items-center gap-2">
                  <span className="text-base">{c.icon}</span>
                  <div>
                    <div className="font-bold text-slate-900">{c.product_name_uz}</div>
                    <div className="text-[10px] text-slate-500">O'rtacha: {formatUzs(c.avg_price_uzs)}</div>
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-extrabold text-rose-600">
                    {c.contribution_pts >= 0 ? '+' : ''}
                    {c.contribution_pts} ball
                  </div>
                  <div className="text-[10px] text-slate-500">
                    ({c.pct_change_30d >= 0 ? '+' : ''}
                    {c.pct_change_30d}%)
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 5. Retail DBSCAN Collusion + Shortage Signals (Price-free Supplier Alerts) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-2xl border border-rose-200 dark:border-rose-900 p-4 sm:p-5 shadow-sm space-y-3 mizan-card">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
              <Network className="w-4 h-4 text-rose-600" /> Chakana bozor DBSCAN klasteri + Ustun mavqe xavflari
            </h3>
          </div>

          {data.collusion_signals.map((sig, idx) => (
            <div key={idx} className="rounded-xl bg-rose-50/60 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 p-3 space-y-2">
              <div className="text-xs font-bold text-rose-900 dark:text-rose-200">{sig.summary_uz}</div>
              <div className="text-[10px] text-rose-700 dark:text-rose-300 font-mono">
                {sig.algorithm} • +{sig.min_pct}% .. +{sig.max_pct}%
              </div>
              <div className="space-y-1">
                {sig.stores.map((st) => (
                  <div key={st.store_id} className="flex justify-between text-[11px] bg-white rounded-lg px-2 py-1 border border-rose-100">
                    <span className="font-semibold text-slate-800">{st.llc_name}</span>
                    <span className="font-bold text-rose-600">+{st.pct_change}%</span>
                  </div>
                ))}
              </div>
            </div>
          ))}

          {/* Dominance Risks */}
          <div className="space-y-1.5 pt-1">
            <div className="text-xs font-bold text-slate-700">Ustun mavqe (Dominance) monitoringi:</div>
            {(data.dominance_risks || []).map((dr, idx) => (
              <div key={idx} className="p-2.5 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 text-xs flex items-center justify-between gap-2">
                <div>
                  <div className="font-bold text-slate-900">{dr.region_uz} — {dr.market_uz}</div>
                  <div className="text-[11px] text-slate-600">{dr.group_uz}</div>
                </div>
                <span className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white font-extrabold shrink-0">
                  {dr.share_pct}% (me'yor {dr.threshold_pct}%)
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Shortage Signals */}
        <div className="bg-white rounded-2xl border border-amber-200 dark:border-amber-900 p-4 sm:p-5 shadow-sm space-y-3 mizan-card">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
              <Flame className="w-4 h-4 text-amber-600" /> Hududiy tanqislik signallari (Ta'minotchilar)
            </h3>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-semibold">
              <ShieldCheck className="w-3 h-3" /> Narx ulashilmaydi
            </span>
          </div>

          {alertFeedback && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-300 text-xs text-emerald-950 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>{alertFeedback}</span>
            </div>
          )}

          <div className="space-y-2.5">
            {data.shortage_signals.map((sig) => {
              const key = `${sig.region_code}-${sig.product_code}`;
              return (
                <div key={key} className="rounded-xl bg-amber-50/60 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900 text-sm">{sig.signal_label_uz}</span>
                    <span className="px-2 py-0.5 rounded-lg bg-rose-600 text-white text-xs font-extrabold">
                      +{sig.pct_change_30d}%
                    </span>
                  </div>
                  <p className="text-xs text-slate-600">{sig.supplier_payload_preview_uz}</p>
                  <button
                    type="button"
                    disabled={sendingKey === key}
                    onClick={() => handleSendShortage(sig)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-emerald-600 text-white text-xs font-bold hover:opacity-90 disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" />
                    {sendingKey === key ? 'Yuborilmoqda...' : "Ta'minotchilarga tanqislik xabari yuborish"}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* 6. 14 Regions x 8 Products Heatmap */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm mizan-card">
        <h3 className="font-bold text-slate-900 text-sm mb-3">
          Hudud × Mahsulot narx o'zgarishi issiqlik xaritasi (30 kunlik %, oy: {data.latest_month})
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse min-w-[700px]">
            <thead>
              <tr className="bg-slate-100 text-slate-700">
                <th className="text-left p-2 rounded-tl-lg font-bold">Hudud</th>
                {data.heatmap[0]?.cells.map((c) => (
                  <th key={c.product_code} className="p-2 text-center font-bold">
                    {c.product_name_uz}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.heatmap.map((row) => (
                <tr key={row.region_code} className="border-t border-slate-100">
                  <td className="p-2 font-semibold text-slate-900 whitespace-nowrap">{row.region_name_uz}</td>
                  {row.cells.map((cell) => (
                    <td key={cell.product_code} className="p-1 text-center">
                      <div className={`rounded-lg py-1.5 px-1 ${heatCellCls(cell.pct_change_30d)}`}>
                        <div>
                          {cell.pct_change_30d > 0 ? '+' : ''}
                          {cell.pct_change_30d}%
                        </div>
                        <div className="text-[9px] opacity-75 font-normal">
                          {Math.round(cell.avg_price_uzs / 1000)}k
                        </div>
                      </div>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
