import React, { useEffect, useState } from 'react';
import { TrendingUp, ArrowUpRight, ArrowDownRight, Terminal, Database, Info } from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { api } from '../../api/client';
import { formatUzs } from '../../constants/uzbekistan';
import ProductIcon from '../../components/ProductIcon';

export default function PriceForecast() {
  const [status, setStatus] = useState(null);
  const [product, setProduct] = useState('');
  const [region, setRegion] = useState('');
  const [marketType, setMarketType] = useState('markets_and_stores');
  const [trajectory, setTrajectory] = useState(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');

  useEffect(() => {
    api
      .getForecastStatus()
      .then((st) => {
        setStatus(st);
        if (st.ready) {
          setProduct(st.products?.[0] || '');
          setRegion(st.regions?.[0] || '');
          setMarketType(st.market_types?.[0] || 'markets_and_stores');
        }
      })
      .catch((e) => setErr(e.message))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!status?.ready || !product || !region) return;
    setErr('');
    api
      .getForecastTrajectory(product, region, marketType)
      .then(setTrajectory)
      .catch((e) => {
        setTrajectory(null);
        setErr(e.message);
      });
  }, [status?.ready, product, region, marketType]);

  if (loading) return <div className="surface p-6 text-sm text-zinc-500">ML prognoz tizimi tekshirilmoqda...</div>;

  if (!status?.ready) {
    return (
      <div className="surface p-6 space-y-4">
        <div className="flex items-start gap-3">
          <span className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-600 flex items-center justify-center shrink-0">
            <Database className="w-5 h-5" />
          </span>
          <div className="space-y-1">
            <div className="text-[11px] font-bold uppercase tracking-wider text-amber-600">
              Rasmiy SIAT ML Modeli kutilmoqda
            </div>
            <h2 className="text-base font-extrabold text-zinc-950 dark:text-white">
              Rasmiy stat.uz / SIAT ma'lumotlari asosida o'qitilgan model hali tayyor emas
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
              Shaffof metodologiya tamoyiliga ko'ra, prognozlar <strong>hech qachon sintetik yoki o'ylab topilgan narxlarda</strong> ko'rsatilmaydi.
              Rasmiy SIAT (1.11.03.0001 / 0002 / 0003) fayllarini yuklab, pipeline ni ishga tushirganingizdan so'ng bu sahifada real 1–3 oylik narx prognozlari chiqadi.
            </p>
          </div>
        </div>

        <div className="surface-subtle p-4 space-y-2">
          <div className="text-xs font-bold text-zinc-700 dark:text-zinc-200 flex items-center gap-1.5">
            <Terminal className="w-4 h-4 text-emerald-600" /> Ishga tushirish buyruqlari (online terminalda):
          </div>
          <pre className="text-xs font-mono text-zinc-800 dark:text-emerald-300 overflow-x-auto leading-relaxed">
{`pip install -r ml_requirements.txt
python run_ml_pipeline.py`}
          </pre>
        </div>
      </div>
    );
  }

  const chartData = trajectory
    ? [
        {
          month: trajectory.forecast_origin,
          price: trajectory.last_official_price_uzs,
          label: 'Joriy rasmiy',
        },
        ...trajectory.forecasts.map((f) => ({
          month: f.target_month,
          price: f.predicted_price_uzs,
          label: `+${f.horizon} oy`,
        })),
      ]
    : [];

  return (
    <div className="space-y-6 animate-fade-slide">
      <div className="surface p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
              Rasmiy stat.uz / SIAT ML Prognozi · {status.model_name}
            </div>
            <h2 className="text-lg font-extrabold text-zinc-950 dark:text-white flex items-center gap-2 mt-0.5">
              <TrendingUp className="w-5 h-5 text-emerald-600" /> Kelgusi 1–3 oylik o'rtacha narx prognozi
            </h2>
          </div>
          {status.validation_metrics && (
            <div className="surface-subtle px-3.5 py-2 text-xs num">
              <span className="text-zinc-500">Val MAE: </span>
              <strong className="text-zinc-900 dark:text-white">{formatUzs(status.validation_metrics.mae_uzs)}</strong>
              <span className="mx-2 text-zinc-300">|</span>
              <span className="text-zinc-500">WAPE: </span>
              <strong className="text-emerald-600">{status.validation_metrics.wape_pct}%</strong>
            </div>
          )}
        </div>

        {/* Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-zinc-500 mb-1">Mahsulot</label>
            <select
              value={product}
              onChange={(e) => setProduct(e.target.value)}
              className="w-full rounded-xl border border-zinc-200 dark:border-obsidian-700 px-3 py-2 text-sm font-semibold"
            >
              {status.products.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-zinc-500 mb-1">Hudud</label>
            <select
              value={region}
              onChange={(e) => setRegion(e.target.value)}
              className="w-full rounded-xl border border-zinc-200 dark:border-obsidian-700 px-3 py-2 text-sm font-semibold"
            >
              {status.regions.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-zinc-500 mb-1">Savdo turi</label>
            <select
              value={marketType}
              onChange={(e) => setMarketType(e.target.value)}
              className="w-full rounded-xl border border-zinc-200 dark:border-obsidian-700 px-3 py-2 text-sm font-semibold"
            >
              {status.market_types.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>
        </div>

        {err && <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-700 dark:text-rose-300">{err}</div>}

        {trajectory && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 num">
              {trajectory.forecasts.map((f) => {
                const up = f.expected_inflation_pct >= 0;
                return (
                  <div key={f.horizon} className="surface-subtle p-4 space-y-1.5">
                    <div className="flex items-center justify-between text-xs text-zinc-500">
                      <span className="font-semibold">+{f.horizon} oy ({f.target_month})</span>
                      <ProductIcon code={f.product} size="sm" />
                    </div>
                    <div className="text-2xl font-extrabold text-zinc-950 dark:text-white">
                      {formatUzs(f.predicted_price_uzs)}
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className={`inline-flex items-center font-bold ${up ? 'text-rose-600' : 'text-emerald-600'}`}>
                        {up ? <ArrowUpRight className="w-3.5 h-3.5" /> : <ArrowDownRight className="w-3.5 h-3.5" />}
                        {up ? '+' : ''}
                        {f.expected_inflation_pct}%
                      </span>
                      <span className="text-[11px] text-zinc-400">{f.unit}</span>
                    </div>
                    {f.prediction_interval_90_uzs && (
                      <div className="text-[10px] text-zinc-400 pt-1 border-t border-zinc-200/70 dark:border-obsidian-700">
                        90% oraliq: {formatUzs(f.prediction_interval_90_uzs[0])} – {formatUzs(f.prediction_interval_90_uzs[1])}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="h-60 w-full surface-subtle p-3.5">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData}>
                  <defs>
                    <linearGradient id="consumerForecastGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#059669" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#059669" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                  <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                  <YAxis domain={['auto', 'auto']} tick={{ fontSize: 11 }} width={56} />
                  <Tooltip formatter={(v) => [formatUzs(v), 'Narx']} />
                  <Area type="monotone" dataKey="price" stroke="#059669" strokeWidth={2.5} fill="url(#consumerForecastGrad)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </>
        )}

        <div className="text-[11px] text-zinc-400 flex items-center gap-1.5">
          <Info className="w-3.5 h-3.5 shrink-0" />
          <span>
            Prototip prognoz: rasmiy oylik o'rtacha narxlar asosida hisoblangan; kutilmagan bozor shoklarini kafolatlamaydi.
          </span>
        </div>
      </div>
    </div>
  );
}
