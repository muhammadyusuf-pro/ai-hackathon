import React, { useEffect, useState } from 'react';
import { TrendingUp, AlertTriangle, Database, Terminal, Award } from 'lucide-react';
import { api } from '../../api/client';
import { formatUzs } from '../../constants/uzbekistan';
import ProductIcon from '../../components/ProductIcon';

export default function InflationForecastPanel() {
  const [horizon, setHorizon] = useState(1);
  const [outlook, setOutlook] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    api
      .getCommitteeInflationOutlook(horizon)
      .then(setOutlook)
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [horizon]);

  if (loading) return <div className="surface p-6 text-sm text-zinc-500">ML inflyatsiya prognozi yuklanmoqda...</div>;

  if (!outlook?.ready) {
    return (
      <div className="surface p-6 space-y-4">
        <div className="flex items-start gap-3">
          <span className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-600 flex items-center justify-center shrink-0">
            <Database className="w-5 h-5" />
          </span>
          <div className="space-y-1">
            <div className="text-[11px] font-bold uppercase tracking-wider text-amber-600">
              Qo'mita ML Inflyatsiya Prognozi — Model hali o'qitilmagan
            </div>
            <h3 className="text-base font-extrabold text-zinc-950 dark:text-white">
              Yagona ML model (Iste'molchiga narx, Qo'mitaga kutilayotgan inflyatsiya %)
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
              Rasmiy SIAT ma'lumotlarini yuklab o'qitish tugagach, ushbu panelda barcha mahsulotlar va hududlar bo'yicha
              1–3 oylik kutilayotgan narx o'sishi (%) va erta ogohlantirish signallari ko'rinadi.
            </p>
          </div>
        </div>
        <div className="surface-subtle p-4 space-y-2">
          <div className="text-xs font-bold text-zinc-700 dark:text-zinc-200 flex items-center gap-1.5">
            <Terminal className="w-4 h-4 text-emerald-600" /> Pipeline ishga tushirish:
          </div>
          <pre className="text-xs font-mono text-zinc-800 dark:text-emerald-300 overflow-x-auto leading-relaxed">
{`pip install -r ml_requirements.txt
python run_ml_pipeline.py`}
          </pre>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-slide">
      {/* Header + Horizon Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
            Yagona Rasmiy SIAT ML Modeli · {outlook.model_name}
          </div>
          <h2 className="text-lg font-extrabold text-zinc-950 dark:text-white mt-0.5">
            Kutilayotgan Oziq-Ovqat Inflyatsiyasi Prognozi (+{horizon} oy)
          </h2>
        </div>

        <div className="flex gap-1 bg-zinc-100 dark:bg-obsidian-850 p-1 rounded-xl border border-zinc-200 dark:border-obsidian-700 text-xs">
          {[1, 2, 3].map((h) => (
            <button
              key={h}
              type="button"
              onClick={() => setHorizon(h)}
              className={`px-3 py-1.5 rounded-lg font-bold transition ${
                horizon === h
                  ? 'bg-white dark:bg-obsidian-800 text-zinc-950 dark:text-white shadow-sm'
                  : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-white'
              }`}
            >
              +{h} oy
            </button>
          ))}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 num">
        <div className="surface p-4">
          <div className="text-[11px] font-medium text-zinc-500 flex items-center gap-1.5">
            <TrendingUp className="w-3.5 h-3.5 text-emerald-600" /> O'rtacha kutilayotgan inflyatsiya
          </div>
          <div className="text-2xl font-extrabold text-zinc-950 dark:text-white mt-1.5">
            {outlook.avg_expected_inflation_pct >= 0 ? '+' : ''}
            {outlook.avg_expected_inflation_pct}%
          </div>
          <div className="text-[11px] text-zinc-400 mt-0.5">+{horizon} oy gorizonti bo'yicha</div>
        </div>

        <div className="surface p-4">
          <div className="text-[11px] font-medium text-zinc-500 flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 text-rose-600" /> Yuqori inflyatsiya xavfi (≥ +4%)
          </div>
          <div className="text-2xl font-extrabold text-rose-600 mt-1.5">{outlook.high_inflation_alerts_count}</div>
          <div className="text-[11px] text-zinc-400 mt-0.5">Erta ogohlantirish ob'ektlari</div>
        </div>

        <div className="surface p-4">
          <div className="text-[11px] font-medium text-zinc-500 flex items-center gap-1.5">
            <Award className="w-3.5 h-3.5 text-emerald-600" /> Model aniqligi (Test)
          </div>
          <div className="text-2xl font-extrabold text-zinc-950 dark:text-white mt-1.5">
            WAPE {outlook.test_metrics?.wape_pct ?? '—'}%
          </div>
          <div className="text-[11px] text-zinc-400 mt-0.5">
            Test MAE: {formatUzs(outlook.test_metrics?.mae_uzs)}
          </div>
        </div>
      </div>

      {/* Ranked Inflation Table */}
      <div className="surface p-5 space-y-3">
        <h3 className="font-bold text-zinc-950 dark:text-white text-sm">
          Mahsulot va hududlar kesimida kutilayotgan narx o'zgarishi (+{horizon} oy)
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-xs min-w-[640px] num">
            <thead>
              <tr className="border-b border-zinc-200 dark:border-obsidian-700 text-zinc-400 text-[11px] uppercase tracking-wider text-left">
                <th className="py-2.5 px-2">Mahsulot</th>
                <th className="py-2.5 px-2">Hudud</th>
                <th className="py-2.5 px-2 text-right">Joriy rasmiy narx</th>
                <th className="py-2.5 px-2 text-right">Prognoz ({outlook.items?.[0]?.target_month || ''})</th>
                <th className="py-2.5 px-2 text-right">Kutilayotgan inflyatsiya</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-obsidian-800">
              {(outlook.items || []).slice(0, 25).map((r, i) => (
                <tr key={i} className="hover:bg-zinc-50 dark:hover:bg-obsidian-850">
                  <td className="py-2.5 px-2 font-bold text-zinc-900 dark:text-white flex items-center gap-2">
                    <ProductIcon code={r.product} size="sm" /> {r.product}
                  </td>
                  <td className="py-2.5 px-2 text-zinc-600 dark:text-zinc-300">{r.region}</td>
                  <td className="py-2.5 px-2 text-right text-zinc-500">{formatUzs(r.last_official_price_uzs)}</td>
                  <td className="py-2.5 px-2 text-right font-bold text-zinc-950 dark:text-white">
                    {formatUzs(r.predicted_price_uzs)}
                  </td>
                  <td className="py-2.5 px-2 text-right">
                    <span
                      className={`px-2 py-0.5 rounded-md font-bold ${
                        r.expected_inflation_pct >= 4
                          ? 'bg-rose-600 text-white'
                          : r.expected_inflation_pct > 0
                          ? 'bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                          : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                      }`}
                    >
                      {r.expected_inflation_pct >= 0 ? '+' : ''}
                      {r.expected_inflation_pct}%
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
