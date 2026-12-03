import React, { useEffect, useState } from 'react';
import {
  Tag,
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  Info,
  Clock,
  Calculator,
  TrendingUp,
} from 'lucide-react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ReferenceLine,
} from 'recharts';
import { api } from '../../api/client';

function fmtMoney(val, currency = 'UZS') {
  const n = Number(val || 0);
  if (currency === 'USD') {
    return `$${n.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
  }
  return `${Math.round(n).toLocaleString('ru-RU')} so'm`;
}

const STATUS_STYLE = {
  potentially_misleading: {
    badge: 'bg-rose-600 text-white',
    border: 'border-l-rose-600',
    bg: 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-200 dark:border-rose-900',
  },
  needs_verification: {
    badge: 'bg-amber-500 text-white',
    border: 'border-l-amber-500',
    bg: 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900',
  },
  evidence_supported: {
    badge: 'bg-emerald-600 text-white',
    border: 'border-l-emerald-600',
    bg: 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900',
  },
};

export default function DiscountAuditPanel() {
  const [windowDays, setWindowDays] = useState(30);
  const [data, setData] = useState(null);
  const [selectedId, setSelectedId] = useState('DISC-2026-LAPTOP');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    api
      .getInspectorDiscountAudit(windowDays)
      .then((res) => {
        setData(res);
        if (res.cases?.length && !res.cases.some((c) => c.case_id === selectedId)) {
          setSelectedId(res.cases[0].case_id);
        }
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [windowDays]);

  if (loading && !data) {
    return <div className="surface p-6 text-sm text-zinc-500">Chegirma auditi ma'lumotlari yuklanmoqda...</div>;
  }

  const cases = data?.cases || [];
  const active = cases.find((c) => c.case_id === selectedId) || cases[0];
  const st = STATUS_STYLE[active?.status] || STATUS_STYLE.needs_verification;
  const m = active?.metrics || {};

  return (
    <div className="space-y-5 animate-fade-slide">
      {/* Header + Configurable Reference Window Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
            Tarixiy narx dalillariga asoslangan chegirma auditi
          </div>
          <h2 className="text-xl font-extrabold tracking-tight text-zinc-950 dark:text-white flex items-center gap-2 mt-0.5">
            <Tag className="w-5 h-5 text-emerald-600" /> Ehtimoliy Chalg'ituvchi Chegirmalarni Aniqlash
          </h2>
        </div>

        <div className="flex items-center gap-2 bg-zinc-100 dark:bg-obsidian-850 p-1 rounded-xl border border-zinc-200 dark:border-obsidian-700 text-xs">
          <span className="px-2 text-[11px] font-semibold text-zinc-500">Tahlil oynasi:</span>
          {[14, 30, 60].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setWindowDays(d)}
              className={`px-3 py-1 rounded-lg font-bold transition num ${
                windowDays === d
                  ? 'bg-white dark:bg-obsidian-800 text-zinc-950 dark:text-white shadow-sm'
                  : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-white'
              }`}
            >
              {d} kun
            </button>
          ))}
        </div>
      </div>

      {/* Case Selector Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {cases.map((c) => {
          const isSel = c.case_id === active?.case_id;
          const cStyle = STATUS_STYLE[c.status] || STATUS_STYLE.needs_verification;
          return (
            <button
              key={c.case_id}
              type="button"
              onClick={() => setSelectedId(c.case_id)}
              className={`text-left surface p-3.5 transition-all border-l-4 ${cStyle.border} ${
                isSel ? 'ring-2 ring-zinc-950 dark:ring-white shadow-sm' : 'opacity-85 hover:opacity-100'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold ${cStyle.badge}`}>
                  {c.status_label_en}
                </span>
                <span className="text-[10px] font-mono text-zinc-400">{c.case_id}</span>
              </div>
              <div className="text-sm font-extrabold text-zinc-950 dark:text-white mt-1.5 truncate">{c.product_name}</div>
              <div className="text-[11px] text-zinc-500 truncate">{c.retailer_name}</div>
              <div className="flex items-center justify-between mt-2 pt-2 border-t border-zinc-100 dark:border-obsidian-800 text-[11px] num">
                <span>
                  Reklama: <strong className="text-zinc-900 dark:text-white">-{c.metrics.advertised_discount_pct}%</strong>
                </span>
                <span>
                  Haqiqiy:{' '}
                  <strong className={c.metrics.discount_gap_pp >= 10 ? 'text-rose-600' : 'text-emerald-600'}>
                    {c.metrics.evidence_based_discount_pct >= 0 ? '-' : '+'}
                    {Math.abs(c.metrics.evidence_based_discount_pct)}%
                  </strong>
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Active Case Evidence Dashboard */}
      {active && (
        <div className={`surface p-5 space-y-5 border-l-4 ${st.border}`}>
          {/* Top Verdict + 3 Core Calculations */}
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1 max-w-xl">
              <div className="flex items-center gap-2">
                <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[10px] font-extrabold ${st.badge}`}>
                  {active.status === 'evidence_supported' ? (
                    <CheckCircle2 className="w-3 h-3" />
                  ) : (
                    <AlertTriangle className="w-3 h-3" />
                  )}
                  {active.status_label_uz}
                </span>
              </div>
              <h3 className="text-lg font-extrabold text-zinc-950 dark:text-white">{active.product_name}</h3>
              <p className="text-xs text-zinc-500">
                {active.retailer_name} · Aksiya sanasi: <span className="font-mono">{active.promo_start_date}</span> ·{' '}
                {active.reference_window_days}-kunlik eng past narx:{' '}
                <strong className="text-zinc-900 dark:text-white">
                  {fmtMoney(m.lowest_prior_price, active.currency)}
                </strong>{' '}
                ({m.lowest_prior_date})
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2.5 num shrink-0">
              <div className="surface-subtle px-3.5 py-2.5 text-center">
                <div className="text-[10px] text-zinc-400 font-semibold uppercase">Reklama chegirma</div>
                <div className="text-xl font-extrabold text-zinc-950 dark:text-white mt-0.5">
                  -{m.advertised_discount_pct}%
                </div>
                <div className="text-[10px] text-zinc-400">
                  {fmtMoney(m.advertised_prev_price, active.currency)} → {fmtMoney(m.current_promo_price, active.currency)}
                </div>
              </div>
              <div className="surface-subtle px-3.5 py-2.5 text-center">
                <div className="text-[10px] text-zinc-400 font-semibold uppercase">Haqiqiy chegirma</div>
                <div
                  className={`text-xl font-extrabold mt-0.5 ${
                    m.evidence_based_discount_pct <= 2 && m.advertised_discount_pct >= 10
                      ? 'text-rose-600'
                      : 'text-emerald-600'
                  }`}
                >
                  {m.evidence_based_discount_pct >= 0 ? `-${m.evidence_based_discount_pct}%` : `+${Math.abs(m.evidence_based_discount_pct)}%`}
                </div>
                <div className="text-[10px] text-zinc-400">
                  {active.reference_window_days}k eng past narxga nisbatan
                </div>
              </div>
              <div className="surface-subtle px-3.5 py-2.5 text-center">
                <div className="text-[10px] text-zinc-400 font-semibold uppercase">Farq (Og'ish)</div>
                <div className={`text-xl font-extrabold mt-0.5 ${m.discount_gap_pp >= 10 ? 'text-rose-600' : 'text-emerald-600'}`}>
                  {m.discount_gap_pp >= 0 ? '+' : ''}
                  {m.discount_gap_pp} f.p.
                </div>
                <div className="text-[10px] text-zinc-400">Reklama − Haqiqiy</div>
              </div>
            </div>
          </div>

          {/* Historical Price Chart + Formulas */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div className="lg:col-span-7 surface-subtle p-4 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-zinc-900 dark:text-white flex items-center gap-1.5">
                  <TrendingUp className="w-4 h-4 text-emerald-600" />
                  Tarixiy narx dinamikasi ({active.reference_window_days} kunlik tahlil)
                </span>
                <span className="text-[10px] text-zinc-500">Yashil chiziq: {active.reference_window_days}k eng past narx</span>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={active.chart_series}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                    <XAxis dataKey="date" tick={{ fontSize: 10 }} tickFormatter={(d) => d.slice(5)} />
                    <YAxis domain={['auto', 'auto']} tick={{ fontSize: 10 }} width={62} />
                    <Tooltip formatter={(v) => [fmtMoney(v, active.currency), 'Narx']} />
                    <ReferenceLine
                      y={m.lowest_prior_price}
                      stroke="#059669"
                      strokeDasharray="5 5"
                      label={{ value: `${active.reference_window_days}k min`, position: 'insideBottomLeft', fontSize: 10, fill: '#059669' }}
                    />
                    <ReferenceLine
                      y={m.advertised_prev_price}
                      stroke="#e11d48"
                      strokeDasharray="3 3"
                      label={{ value: 'Eski narx (reklama)', position: 'insideTopLeft', fontSize: 10, fill: '#e11d48' }}
                    />
                    <Line
                      type="stepAfter"
                      dataKey="price"
                      stroke="#2563eb"
                      strokeWidth={2.6}
                      dot={{ r: 3 }}
                      activeDot={{ r: 5 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Formulas & Suspicious Pre-Promo Spikes */}
            <div className="lg:col-span-5 space-y-3">
              <div className="surface-subtle p-3.5 space-y-2 text-xs">
                <div className="font-bold text-zinc-900 dark:text-white flex items-center gap-1.5">
                  <Calculator className="w-4 h-4 text-emerald-600" /> Hisob-kitob formulalari
                </div>
                <div className="space-y-1.5 font-mono text-[11px] text-zinc-700 dark:text-zinc-300">
                  <div className="bg-white dark:bg-obsidian-900 p-2 rounded-lg border border-zinc-200/70 dark:border-obsidian-700">
                    <span className="text-zinc-400 block text-[10px]">Reklama chegirmasi:</span>
                    {active.formulas?.advertised_discount}
                  </div>
                  <div className="bg-white dark:bg-obsidian-900 p-2 rounded-lg border border-zinc-200/70 dark:border-obsidian-700">
                    <span className="text-zinc-400 block text-[10px]">Tarixiy haqiqiy chegirma:</span>
                    {active.formulas?.actual_discount}
                  </div>
                  <div className="bg-white dark:bg-obsidian-900 p-2 rounded-lg border border-zinc-200/70 dark:border-obsidian-700">
                    <span className="text-zinc-400 block text-[10px]">Chegirma og'ishi (farq):</span>
                    {active.formulas?.discount_gap}
                  </div>
                </div>
              </div>

              <div className="surface-subtle p-3.5 space-y-2 text-xs">
                <div className="font-bold text-zinc-900 dark:text-white flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-rose-600" /> Aksiyadan oldingi keskin oshishlar ({active.pre_promo_spike_window_days} kun)
                </div>
                {active.suspicious_pre_promo_spikes?.length > 0 ? (
                  <div className="space-y-1.5 num">
                    {active.suspicious_pre_promo_spikes.map((sp, i) => (
                      <div key={i} className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-[11px]">
                        <div className="font-bold text-rose-800 dark:text-rose-200">
                          {sp.date} (aksiyadan {sp.days_before_promo} kun oldin): +{sp.step_increase_pct}%
                        </div>
                        <div className="text-rose-700/80 dark:text-rose-300/80">
                          {fmtMoney(sp.from_price, active.currency)} → {fmtMoney(sp.to_price, active.currency)}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-[11px] text-emerald-700 dark:text-emerald-400 font-semibold">
                    Aksiyadan oldin shubhali sun'iy narx oshishi qayd etilmadi.
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* 4 Inspector Decision-Support Questions */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {(active.inspector_qa || []).map((qa, idx) => (
              <div
                key={idx}
                className={`rounded-xl border p-3.5 space-y-1 ${
                  qa.flagged
                    ? 'bg-rose-50/50 dark:bg-rose-950/20 border-rose-200/80 dark:border-rose-900/70'
                    : 'bg-zinc-50/80 dark:bg-obsidian-850 border-zinc-200/80 dark:border-obsidian-700'
                }`}
              >
                <div className="text-xs font-extrabold text-zinc-900 dark:text-white flex items-center gap-1.5">
                  <HelpCircle className={`w-3.5 h-3.5 shrink-0 ${qa.flagged ? 'text-rose-600' : 'text-emerald-600'}`} />
                  {qa.question_uz}
                </div>
                <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">{qa.answer_uz}</p>
              </div>
            ))}
          </div>

          {/* Methodology & Non-Accusatory Legal Disclaimer */}
          <div className="rounded-xl bg-zinc-50 dark:bg-obsidian-850 border border-zinc-200 dark:border-obsidian-700 p-3 text-[11px] text-zinc-500 dark:text-zinc-400 flex items-start gap-2">
            <Info className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <span>{active.methodology_note_uz}</span>
          </div>
        </div>
      )}
    </div>
  );
}
