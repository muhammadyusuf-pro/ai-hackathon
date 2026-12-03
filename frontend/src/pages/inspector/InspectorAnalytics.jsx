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
  AlertTriangle,
} from 'lucide-react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from 'recharts';
import { api } from '../../api/client';
import { formatUzs } from '../../constants/uzbekistan';
import ProductIcon from '../../components/ProductIcon';

function anomalyTileCls(score) {
  if (score >= 0.75) {
    return 'bg-rose-600 text-white border-rose-700 shadow-sm';
  }
  if (score >= 0.58) {
    return 'bg-amber-50 dark:bg-amber-950/35 text-amber-950 dark:text-amber-100 border-amber-300 dark:border-amber-800';
  }
  return 'bg-zinc-50 dark:bg-obsidian-850 text-zinc-900 dark:text-zinc-100 border-zinc-200 dark:border-obsidian-700';
}

function heatCellCls(pct) {
  if (pct >= 8) return 'bg-rose-600 text-white font-bold';
  if (pct >= 4) return 'bg-rose-100 text-rose-900 font-semibold dark:bg-rose-950/60 dark:text-rose-200';
  if (pct >= 1.5) return 'bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200';
  if (pct <= -1) return 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300';
  return 'bg-zinc-50 text-zinc-600 dark:bg-obsidian-850 dark:text-zinc-400';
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

  if (!data) return <div className="surface p-6 text-sm text-zinc-500">Qo'mita analitikasi yuklanmoqda...</div>;

  const kpis = data.executive_kpis;
  const cartel = data.samarkand_cartel;
  const laspeyres = data.laspeyres;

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
    <div className="space-y-6 animate-fade-slide">
      {/* Executive Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
            Raqobat Qo'mitasi · Monitoring
          </div>
          <h2 className="text-xl font-extrabold tracking-tight text-zinc-950 dark:text-white mt-0.5">
            Makro-Narx, Anomaliya va Kartel Nazorati
          </h2>
        </div>
        <button
          type="button"
          disabled={exporting}
          onClick={handleExportCsv}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 text-xs font-bold hover:opacity-90 transition shadow-sm"
        >
          <Download className="w-3.5 h-3.5" />
          {exporting ? 'Yuklanmoqda...' : 'CSV eksport (narx.stat.uz)'}
        </button>
      </div>

      {/* 1. 5 Clean Executive KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5 num">
        <div className="surface p-4 mizan-card">
          <div className="text-[11px] font-medium text-zinc-500 flex items-center gap-1.5">
            <Activity className="w-3.5 h-3.5 text-emerald-600" /> Laspeyres indeksi
          </div>
          <div className="text-2xl font-extrabold text-zinc-950 dark:text-white mt-1.5">{kpis.laspeyres_index}</div>
          <div className="text-xs font-semibold text-rose-600 mt-0.5">
            {kpis.laspeyres_change_pct >= 0 ? '+' : ''}
            {kpis.laspeyres_change_pct}% (30 kun)
          </div>
        </div>

        <div className="surface p-4 mizan-card">
          <div className="text-[11px] font-medium text-zinc-500 flex items-center gap-1.5">
            <AlertOctagon className="w-3.5 h-3.5 text-rose-600" /> Faol anomaliyalar
          </div>
          <div className="text-2xl font-extrabold text-rose-600 mt-1.5">{kpis.active_anomalies}</div>
          <div className="text-[11px] text-zinc-400 mt-0.5">Isolation Forest ≥ 0.65</div>
        </div>

        <div className="surface p-4 mizan-card">
          <div className="text-[11px] font-medium text-zinc-500 flex items-center gap-1.5">
            <Network className="w-3.5 h-3.5 text-rose-600" /> Kartel signallari
          </div>
          <div className="text-2xl font-extrabold text-rose-600 mt-1.5">{kpis.cartel_signals}</div>
          <div className="text-[11px] text-zinc-400 mt-0.5">Ulgurji + chakana</div>
        </div>

        <div className="surface p-4 mizan-card">
          <div className="text-[11px] font-medium text-zinc-500 flex items-center gap-1.5">
            <MessageSquareWarning className="w-3.5 h-3.5 text-amber-600" /> Yangi shikoyatlar
          </div>
          <div className="text-2xl font-extrabold text-zinc-950 dark:text-white mt-1.5">{kpis.new_complaints}</div>
          <div className="text-[11px] text-zinc-400 mt-0.5">Inspektor navbatida</div>
        </div>

        <div className="surface p-4 mizan-card col-span-2 sm:col-span-1">
          <div className="text-[11px] font-medium text-zinc-500 flex items-center gap-1.5">
            <Crown className="w-3.5 h-3.5 text-amber-600" /> Ustun mavqe xavfi
          </div>
          <div className="text-2xl font-extrabold text-zinc-950 dark:text-white mt-1.5">{kpis.dominance_risks}</div>
          <div className="text-[11px] text-rose-600 font-semibold mt-0.5">Samarqand · 86% ulush</div>
        </div>
      </div>

      {/* 2. Samarkand Sugar Cartel Detector (4 Wholesalers vs Control Seller) */}
      <section className="surface p-5 space-y-5 border-l-4 border-l-rose-600">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 text-[10px] font-bold uppercase tracking-wider">
              <AlertTriangle className="w-3 h-3" /> Yuqori ehtimolli kartel · {cartel.case_code}
            </div>
            <h3 className="font-extrabold text-zinc-950 dark:text-white text-base sm:text-lg mt-1.5">
              {cartel.title_uz}
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 leading-relaxed">{cartel.summary_uz}</p>
          </div>

          <div className="flex flex-wrap gap-2.5 shrink-0 num">
            {cartel.precision_assessment && (
              <div className="rounded-xl bg-rose-600 text-white px-3.5 py-2 text-center shadow-sm">
                <div className="text-[10px] uppercase opacity-85 font-semibold">Ko'p omilli ball</div>
                <div className="text-xl font-extrabold">{cartel.precision_assessment.confidence_score}/100</div>
              </div>
            )}
            <div className="surface-subtle px-3.5 py-2 text-center">
              <div className="text-[10px] uppercase text-zinc-400 font-semibold">SIAT ML kutilma</div>
              <div className="text-xl font-extrabold text-emerald-600">
                {cartel.precision_assessment?.ml_expected_pct >= 0 ? '+' : ''}
                {cartel.precision_assessment?.ml_expected_pct ?? 1.0}%
              </div>
            </div>
            <div className="surface-subtle px-3.5 py-2 text-center">
              <div className="text-[10px] uppercase text-zinc-400 font-semibold">Zaxira chiqimi</div>
              <div className="text-xl font-extrabold text-indigo-600 dark:text-indigo-400">
                {cartel.cartel_stock_change_pct ?? -38}%
              </div>
            </div>
            <div className="surface-subtle px-3.5 py-2 text-center">
              <div className="text-[10px] uppercase text-zinc-400 font-semibold">Ulush</div>
              <div className="text-xl font-extrabold text-rose-600">{cartel.combined_market_share_pct}%</div>
            </div>
          </div>
        </div>

        {/* 5-Factor Precision Cartel Verification Strip (ML Forecast + Stock Withholding + Control) */}
        {cartel.precision_assessment?.factors && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 num">
            {cartel.precision_assessment.factors.map((fac) => {
              const pct = Math.min(100, Math.round((fac.score / fac.max_score) * 100));
              return (
                <div key={fac.key} className="surface-subtle p-3 space-y-1.5">
                  <div className="flex items-center justify-between gap-1 text-[11px]">
                    <span className="font-bold text-zinc-800 dark:text-zinc-200 truncate">{fac.label_uz}</span>
                    <span className="font-extrabold text-rose-600 shrink-0">
                      {fac.score}/{fac.max_score}
                    </span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-zinc-200 dark:bg-obsidian-700 overflow-hidden">
                    <div className="h-full rounded-full bg-rose-600" style={{ width: `${pct}%` }} />
                  </div>
                  <div className="text-[10px] text-zinc-500 dark:text-zinc-400 leading-snug">{fac.detail_uz}</div>
                </div>
              );
            })}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
          <div className="lg:col-span-7 h-64 w-full surface-subtle p-3.5">
            <div className="text-[11px] font-semibold text-zinc-500 mb-2">
              14 kunlik ulgurji shakar narxi (4 kartel sotuvchisi vs Mustaqil nazorat sotuvchisi)
            </div>
            <ResponsiveContainer width="100%" height="88%">
              <LineChart data={cartel.daily_series}>
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                <YAxis domain={[11500, 14800]} tick={{ fontSize: 10 }} width={46} />
                <Tooltip formatter={(v) => formatUzs(v)} />
                <Legend wrapperStyle={{ fontSize: '10px' }} />
                <Line type="monotone" dataKey="SAM-W1" name="Samarqand Shakar (26%)" stroke="#e11d48" strokeWidth={2.5} dot={false} />
                <Line type="monotone" dataKey="SAM-W2" name="Registon Agro (23%)" stroke="#f43f5e" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="SAM-W3" name="Zarafshon Distr. (20%)" stroke="#be123c" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="SAM-W4" name="Afrosiyob (17%)" stroke="#fb7185" strokeWidth={1.8} dot={false} />
                <Line
                  type="monotone"
                  dataKey="SAM-CTRL"
                  name="Mustaqil Ulgurji — Nazorat (14%)"
                  stroke="#059669"
                  strokeWidth={2.8}
                  strokeDasharray="6 4"
                  dot={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>

          <div className="lg:col-span-5 space-y-2 num">
            {cartel.sellers.map((s) => (
              <div
                key={s.id}
                className={`rounded-xl border p-3 text-xs flex items-center justify-between gap-2 ${
                  s.role === 'cartel'
                    ? 'bg-rose-50/50 dark:bg-rose-950/25 border-rose-200/80 dark:border-rose-900/70'
                    : 'bg-emerald-50/50 dark:bg-emerald-950/25 border-emerald-200/80 dark:border-emerald-900/70'
                }`}
              >
                <div className="min-w-0">
                  <div className="font-bold text-zinc-900 dark:text-white truncate">{s.name}</div>
                  <div className="text-[10px] text-zinc-500 mt-0.5">
                    STIR <span className="font-mono">{s.tax_id}</span> · Ulush <strong>{s.market_share_pct}%</strong>
                    {s.stock_change_pct != null && (
                      <>
                        {' '}· Ombor <strong className={s.stock_change_pct <= -15 ? 'text-indigo-600 dark:text-indigo-400' : 'text-emerald-600'}>{s.stock_change_pct}%</strong>
                      </>
                    )}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="font-mono text-[11px] text-zinc-500">
                    {formatUzs(s.old_price_uzs)} → <strong className="text-zinc-950 dark:text-white">{formatUzs(s.new_price_uzs)}</strong>
                  </div>
                  <span
                    className={`inline-block mt-0.5 px-2 py-0.5 rounded-md text-[10px] font-bold ${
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
      </section>

      {/* 3. Isolation Forest 14-Region Tile Map + Drill-Down */}
      <section className="surface p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-extrabold text-zinc-950 dark:text-white text-base">
              Hududiy Anomaliya Xaritasi — Isolation Forest
            </h3>
            <p className="text-xs text-zinc-500 mt-0.5">
              Hududni tanlang — barcha 8 mahsulotning min/o'rtacha narxi va eng arzon manzillari ochiladi.
            </p>
          </div>
          <div className="flex items-center gap-3 text-[11px] text-zinc-500">
            <span className="inline-flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-zinc-400" /> Normal</span>
            <span className="inline-flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-amber-500" /> Ehtiyot (0.58+)</span>
            <span className="inline-flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-rose-600" /> Anomaliya (0.75+)</span>
          </div>
        </div>

        <div className="overflow-x-auto pb-1">
          <div className="grid grid-cols-6 gap-2.5 min-w-[620px]">
            {grid.flatMap((row, rIdx) =>
              row.map((rg, cIdx) => {
                if (!rg) return <div key={`empty-${rIdx}-${cIdx}`} />;
                const selected = drillRegion?.code === rg.code;
                return (
                  <button
                    key={rg.code}
                    type="button"
                    onClick={() => setSelectedRegionCode(rg.code)}
                    className={`text-left rounded-xl border p-3 transition-all hover:shadow-sm ${anomalyTileCls(
                      rg.anomaly_score
                    )} ${selected ? 'ring-2 ring-zinc-950 dark:ring-white ring-offset-2 dark:ring-offset-obsidian-900' : ''}`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[11px] font-bold truncate">{rg.name_uz}</span>
                      <span className="text-[10px] font-mono opacity-75">{rg.code}</span>
                    </div>
                    <div className="text-xl font-extrabold mt-1 num">{rg.anomaly_score.toFixed(2)}</div>
                    <div className="text-[10px] truncate opacity-85 mt-0.5">{rg.top_driver_uz}</div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {drillRegion && (
          <div className="surface-subtle p-4 space-y-3 animate-scale-in">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                  Hududiy Drill-Down · {drillRegion.name_uz}
                </div>
                <div className="text-sm font-bold text-zinc-950 dark:text-white mt-0.5 num">
                  Anomaliya bali: <span className="text-rose-600">{drillRegion.anomaly_score.toFixed(2)}</span> · Omil: {drillRegion.top_driver_uz}
                </div>
              </div>
              {drillRegion.has_cartel_signal && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-rose-600 text-white text-[11px] font-bold">
                  <AlertTriangle className="w-3.5 h-3.5" /> Kartel signali faol
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {(drillRegion.products || []).map((p) => (
                <div key={p.product_code} className="bg-white dark:bg-obsidian-900 rounded-xl border border-zinc-200/80 dark:border-obsidian-700 p-3 text-xs space-y-2 num">
                  <div className="flex items-center justify-between gap-1">
                    <div className="flex items-center gap-2 min-w-0">
                      <ProductIcon code={p.product_code} size="sm" />
                      <span className="font-bold text-zinc-900 dark:text-white truncate">{p.product_name_uz}</span>
                    </div>
                    <span className={`font-bold text-[11px] ${p.pct_change_30d >= 6 ? 'text-rose-600' : 'text-emerald-600'}`}>
                      {p.pct_change_30d > 0 ? '+' : ''}
                      {p.pct_change_30d}%
                    </span>
                  </div>
                  <div className="text-[11px] text-zinc-500 flex justify-between">
                    <span>Min: <strong className="text-emerald-600">{formatUzs(p.min_price_uzs)}</strong></span>
                    <span>O'rt: <strong className="text-zinc-800 dark:text-zinc-200">{formatUzs(p.avg_price_uzs)}</strong></span>
                  </div>
                  <div className="pt-1.5 border-t border-zinc-100 dark:border-obsidian-800 text-[10px]">
                    <div className="flex items-center gap-1 font-semibold text-zinc-700 dark:text-zinc-300 truncate">
                      <MapPin className="w-3 h-3 text-emerald-600 shrink-0" /> {p.cheapest_store_name}
                    </div>
                    <div className="flex gap-3 mt-1">
                      <a href={p.yandex_maps_url} target="_blank" rel="noreferrer" className="text-zinc-500 hover:text-amber-600 inline-flex items-center gap-0.5 font-semibold">
                        Yandex <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                      <a href={p.google_maps_url} target="_blank" rel="noreferrer" className="text-zinc-500 hover:text-emerald-600 inline-flex items-center gap-0.5 font-semibold">
                        Google <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* 4. Daily Laspeyres Index Chart + Top Contributors */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 surface p-5">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="font-bold text-zinc-950 dark:text-white text-sm flex items-center gap-2">
                <Activity className="w-4 h-4 text-emerald-600" /> Kunlik Laspeyres Narx Indeksi (30 kun)
              </h3>
              <p className="text-[11px] text-zinc-400 mt-0.5">{laspeyres.base_label}</p>
            </div>
            <span className="px-2.5 py-1 rounded-lg bg-zinc-100 dark:bg-obsidian-800 text-zinc-900 dark:text-white text-xs font-bold num">
              {laspeyres.latest_index} (+{laspeyres.change_30d_pct}%)
            </span>
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={laspeyres.daily_series}>
                <defs>
                  <linearGradient id="laspeyresGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#059669" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#059669" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                <XAxis dataKey="date" tick={{ fontSize: 10 }} interval={4} />
                <YAxis domain={['dataMin - 0.5', 'dataMax + 0.5']} tick={{ fontSize: 10 }} width={40} />
                <Tooltip formatter={(v) => [v, 'Laspeyres indeksi']} />
                <Area type="monotone" dataKey="index" stroke="#059669" strokeWidth={2.5} fill="url(#laspeyresGrad)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 surface p-5 space-y-3">
          <h3 className="font-bold text-zinc-950 dark:text-white text-sm flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-rose-600" /> Asosiy hissa qo'shuvchilar
          </h3>
          <div className="space-y-2 num">
            {laspeyres.top_contributors.map((c) => (
              <div key={c.product_code} className="surface-subtle flex items-center justify-between gap-2 px-3 py-2 text-xs">
                <div className="flex items-center gap-2.5">
                  <ProductIcon code={c.product_code} size="sm" />
                  <div>
                    <div className="font-bold text-zinc-900 dark:text-white">{c.product_name_uz}</div>
                    <div className="text-[10px] text-zinc-400">{formatUzs(c.avg_price_uzs)}</div>
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-extrabold text-rose-600">
                    {c.contribution_pts >= 0 ? '+' : ''}
                    {c.contribution_pts} pt
                  </div>
                  <div className="text-[10px] text-zinc-400">
                    {c.pct_change_30d >= 0 ? '+' : ''}
                    {c.pct_change_30d}%
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 5. Retail DBSCAN + Dominance & Shortage Signals */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="surface p-5 space-y-3.5">
          <h3 className="font-bold text-zinc-950 dark:text-white text-sm flex items-center gap-2">
            <Network className="w-4 h-4 text-rose-600" /> Chakana DBSCAN klasteri va Ustun mavqe
          </h3>

          {data.collusion_signals.map((sig, idx) => {
            const prec = sig.precision_assessment;
            return (
              <div key={idx} className="surface-subtle p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="text-xs font-bold text-zinc-900 dark:text-white">{sig.summary_uz}</div>
                  {prec && (
                    <span className="px-2 py-0.5 rounded-md bg-rose-600 text-white text-[10px] font-extrabold shrink-0 num">
                      {prec.confidence_score}/100
                    </span>
                  )}
                </div>
                <div className="text-[10px] text-zinc-400 font-mono">
                  {sig.algorithm} · +{sig.min_pct}%..+{sig.max_pct}%
                </div>
                {prec && (
                  <div className="flex flex-wrap gap-1.5 text-[10px] num">
                    <span className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-semibold">
                      SIAT ML prognoz: {prec.ml_expected_pct >= 0 ? '+' : ''}
                      {prec.ml_expected_pct}%
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 font-semibold">
                      ML dan og'ish: +{prec.excess_over_ml_pct} f.p.
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 font-semibold">
                      Tugagan: {sig.flagged_out_of_stock_pct ?? 0}% (bozor: {sig.market_out_of_stock_pct ?? 0}%)
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-zinc-200/70 dark:bg-obsidian-800 text-zinc-700 dark:text-zinc-300 font-semibold">
                      Shikoyatlar (30k): {prec.complaints_30d}
                    </span>
                  </div>
                )}
                <div className="space-y-1 num">
                  {sig.stores.map((st) => (
                    <div key={st.store_id} className="flex items-center justify-between text-[11px] bg-white dark:bg-obsidian-900 rounded-lg px-2.5 py-1.5 border border-zinc-200/70 dark:border-obsidian-700">
                      <span className="font-medium text-zinc-800 dark:text-zinc-200 truncate">{st.llc_name}</span>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${st.in_stock === false ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300' : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'}`}>
                          {st.in_stock === false ? 'Tugagan' : 'Bor'}
                        </span>
                        <span className="font-bold text-rose-600">+{st.pct_change}%</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}

          <div className="space-y-2 pt-1">
            {(data.dominance_risks || []).map((dr, idx) => (
              <div key={idx} className="surface-subtle p-3 text-xs flex items-center justify-between gap-2 num">
                <div>
                  <div className="font-bold text-zinc-900 dark:text-white">{dr.region_uz} · {dr.market_uz}</div>
                  <div className="text-[11px] text-zinc-500">{dr.group_uz}</div>
                </div>
                <span className="px-2.5 py-1 rounded-lg bg-zinc-950 dark:bg-rose-600 text-white font-bold shrink-0">
                  {dr.share_pct}%
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="surface p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-bold text-zinc-950 dark:text-white text-sm flex items-center gap-2">
              <Flame className="w-4 h-4 text-amber-600" /> Hududiy tanqislik signallari
            </h3>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 text-[10px] font-semibold">
              <ShieldCheck className="w-3 h-3" /> Narxsiz xabar
            </span>
          </div>

          {alertFeedback && (
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-900 dark:text-emerald-200 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>{alertFeedback}</span>
            </div>
          )}

          <div className="space-y-2.5">
            {data.shortage_signals.map((sig) => {
              const key = `${sig.region_code}-${sig.product_code}`;
              return (
                <div key={key} className="surface-subtle p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-zinc-900 dark:text-white text-sm">{sig.signal_label_uz}</span>
                    <span className="px-2 py-0.5 rounded-md bg-rose-600 text-white text-xs font-bold num">
                      +{sig.pct_change_30d}%
                    </span>
                  </div>
                  <p className="text-xs text-zinc-500">{sig.supplier_payload_preview_uz}</p>
                  <button
                    type="button"
                    disabled={sendingKey === key}
                    onClick={() => handleSendShortage(sig)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-zinc-950 dark:bg-emerald-600 text-white text-xs font-bold hover:opacity-90 disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" />
                    {sendingKey === key ? 'Yuborilmoqda...' : "Ta'minotchilarga xabar yuborish"}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* 6. 14 x 8 Heatmap */}
      <section className="surface p-5">
        <h3 className="font-bold text-zinc-950 dark:text-white text-sm mb-3">
          Hudud × Mahsulot narx o'zgarishi ({data.latest_month})
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse min-w-[700px] num">
            <thead>
              <tr className="text-zinc-400 text-[11px] border-b border-zinc-200 dark:border-obsidian-700">
                <th className="text-left py-2.5 px-2 font-semibold">Hudud</th>
                {data.heatmap[0]?.cells.map((c) => (
                  <th key={c.product_code} className="py-2.5 px-1 text-center font-semibold">
                    {c.product_name_uz}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.heatmap.map((row) => (
                <tr key={row.region_code} className="border-t border-zinc-100 dark:border-obsidian-800">
                  <td className="py-2 px-2 font-semibold text-zinc-900 dark:text-zinc-100 whitespace-nowrap">{row.region_name_uz}</td>
                  {row.cells.map((cell) => (
                    <td key={cell.product_code} className="p-1 text-center">
                      <div className={`rounded-lg py-1.5 px-1 ${heatCellCls(cell.pct_change_30d)}`}>
                        <div>
                          {cell.pct_change_30d > 0 ? '+' : ''}
                          {cell.pct_change_30d}%
                        </div>
                        <div className="text-[9px] opacity-70 font-normal">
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
      </section>
    </div>
  );
}
