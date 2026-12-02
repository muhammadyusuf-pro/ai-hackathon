import React, { useState, useMemo, useEffect } from 'react';
import {
  CheckCircle2,
  Sliders,
  Sparkles,
  TrendingUp,
  Store,
  ShieldCheck,
  Zap,
  CheckCheck,
  Lock,
} from 'lucide-react';
import { api } from '../../api/client';
import { formatUzs } from '../../constants/uzbekistan';

export default function StorePricingPanel({ storeId, pricingData, onRefresh, onToast }) {
  const items = pricingData?.items || [];
  const [selectedCode, setSelectedCode] = useState(items[0]?.product_code || 'milk');
  // Store owner can ONLY adjust discount % (0%..30%); Soliq base price is strictly read-only!
  const [simDiscountPct, setSimDiscountPct] = useState(0);
  const [busyCode, setBusyCode] = useState('');

  const activeItem = useMemo(
    () => items.find((it) => it.product_code === selectedCode) || items[0] || null,
    [items, selectedCode]
  );

  useEffect(() => {
    if (activeItem) {
      setSimDiscountPct(activeItem.discount_percent || 0);
    }
  }, [activeItem?.product_code, activeItem?.discount_percent]);

  const simPrice = useMemo(() => {
    if (!activeItem) return 0;
    return Math.round((activeItem.soliq_base_price_uzs * (100 - simDiscountPct)) / 100 / 50) * 50;
  }, [activeItem, simDiscountPct]);

  // Elasticity = -6 live economic simulation on discount-adjusted price
  const sim = useMemo(() => {
    if (!activeItem || !simPrice) return null;
    const E = activeItem.elasticity || -6;
    const p0 = activeItem.market_avg_uzs;
    const q0 = activeItem.baseline_daily_units;
    const cost = activeItem.unit_cost_uzs;

    const calc = (p) => {
      const units = Math.max(2, Math.round(q0 * Math.pow(p / p0, E)));
      const revenue = units * p;
      const profit = units * (p - cost);
      return { units, revenue, profit };
    };

    const current = calc(activeItem.my_price_uzs);
    const simulated = calc(simPrice);
    const best = calc(activeItem.best_fair_price_uzs);
    const pctUnitsDelta = Math.round(((simulated.units - current.units) / Math.max(1, current.units)) * 100);
    const profitDelta = simulated.profit - current.profit;

    let zone = {
      label: 'Adolatli va raqobatbardosh chegirma zonasi',
      cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200',
    };
    if (simPrice > activeItem.market_avg_uzs * 1.05) {
      zone = {
        label: "Bozordan qimmat — ko'proq chegirma bering (E = -6)",
        cls: 'bg-rose-100 text-rose-800 dark:bg-rose-900/60 dark:text-rose-200',
      };
    } else if (simPrice > activeItem.market_avg_uzs * 1.005) {
      zone = {
        label: "Bozor o'rtachasidan sal yuqori — ehtiyot zona",
        cls: 'bg-amber-100 text-amber-900 dark:bg-amber-900/60 dark:text-amber-200',
      };
    }

    return { current, simulated, best, pctUnitsDelta, profitDelta, zone };
  }, [activeItem, simPrice]);

  const handleApplyDiscount = async (productCode, discountPct) => {
    setBusyCode(productCode);
    try {
      const res = await api.applyStoreDiscount(storeId, productCode, discountPct);
      onToast(res.message_uz);
      onRefresh();
    } catch (e) {
      onToast(e.message);
    } finally {
      setBusyCode('');
    }
  };

  const handleApplyAll = async () => {
    setBusyCode('ALL');
    try {
      const res = await api.applyAllStoreDiscounts(storeId);
      onToast(res.message_uz);
      onRefresh();
    } catch (e) {
      onToast(e.message);
    } finally {
      setBusyCode('');
    }
  };

  if (!activeItem || !sim) {
    return <div className="p-6 text-sm text-slate-500">Narx ma'lumotlari yuklanmoqda...</div>;
  }

  // Scale runs from min discounted price (30% off Soliq) up to Soliq base price (0% off)
  const scaleMin = activeItem.slider_min_uzs;
  const scaleMax = activeItem.slider_max_uzs;
  const sliderSpan = Math.max(1, scaleMax - scaleMin);
  const toPercent = (price) => Math.max(2, Math.min(98, ((price - scaleMin) / sliderSpan) * 100));

  return (
    <div className="space-y-5 animate-fade-slide">
      {/* Soliq Price Integrity Policy Banner */}
      <div className="rounded-2xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50/80 dark:bg-emerald-950/40 p-3.5 text-xs text-emerald-950 dark:text-emerald-100 flex items-start gap-2.5">
        <Lock className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
        <div>
          <strong>Soliq narx uyg'unligi qoidasi:</strong>{' '}
          {pricingData.soliq_price_policy_uz}
        </div>
      </div>

      {/* 1. Price Table: Locked Soliq Base Price + Discount % Only + Apply / Apply All */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm space-y-4 mizan-card">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-bold text-slate-900 text-base flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-emerald-600" /> Soliq narxlari va chegirmalar jadvali
            </h3>
            <p className="text-xs text-slate-500">
              Asosiy narx Soliq tizimidan olingan (o'zgarmas). Faqat tavsiya etilgan chegirma (%) ni qo'llashingiz mumkin.
            </p>
          </div>
          <button
            type="button"
            disabled={busyCode === 'ALL'}
            onClick={handleApplyAll}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 text-white text-xs font-bold hover:from-emerald-700 hover:to-teal-700 shadow-sm disabled:opacity-50"
          >
            <CheckCheck className="w-4 h-4" />
            {busyCode === 'ALL' ? "Qo'llanilmoqda..." : "Barcha chegirmalarni qo'llash (Apply all)"}
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs min-w-[740px]">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 text-left">
                <th className="py-2.5 px-2 font-semibold">Mahsulot</th>
                <th className="py-2.5 px-2 font-semibold text-right">
                  <span className="inline-flex items-center gap-1">
                    <Lock className="w-3 h-3" /> Soliq narxi
                  </span>
                </th>
                <th className="py-2.5 px-2 font-semibold text-center">Joriy chegirma</th>
                <th className="py-2.5 px-2 font-semibold text-right">Sotuv narxim</th>
                <th className="py-2.5 px-2 font-semibold text-right">Bozor o'rtachasi</th>
                <th className="py-2.5 px-2 font-semibold text-right">Tavsiya chegirma</th>
                <th className="py-2.5 px-2 font-semibold text-right">Amal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((it) => {
                const isSelected = it.product_code === activeItem.product_code;
                const alreadyMatched = it.discount_percent === it.recommended_discount_percent;
                return (
                  <tr
                    key={it.product_code}
                    onClick={() => setSelectedCode(it.product_code)}
                    className={`cursor-pointer transition ${
                      isSelected
                        ? 'bg-emerald-50/70 dark:bg-emerald-950/40'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <td className="py-2.5 px-2 font-bold text-slate-900">
                      <span className="mr-1.5">{it.icon}</span>
                      {it.product_name_uz}{' '}
                      <span className="text-[10px] font-normal text-slate-400">({it.unit_uz})</span>
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono text-slate-600">
                      {formatUzs(it.soliq_base_price_uzs)}
                    </td>
                    <td className="py-2.5 px-2 text-center">
                      {it.discount_percent > 0 ? (
                        <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 font-bold text-[11px]">
                          -{it.discount_percent}%
                        </span>
                      ) : (
                        <span className="text-slate-400">0%</span>
                      )}
                    </td>
                    <td className="py-2.5 px-2 text-right font-extrabold text-slate-900">
                      {formatUzs(it.my_price_uzs)}
                    </td>
                    <td className="py-2.5 px-2 text-right text-slate-600 font-medium">
                      {formatUzs(it.market_avg_uzs)}
                    </td>
                    <td className="py-2.5 px-2 text-right font-extrabold text-emerald-600 dark:text-emerald-400">
                      -{it.recommended_discount_percent}% ({formatUzs(it.recommended_price_uzs)})
                    </td>
                    <td className="py-2.5 px-2 text-right" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        disabled={busyCode === it.product_code || alreadyMatched}
                        onClick={() => handleApplyDiscount(it.product_code, it.recommended_discount_percent)}
                        className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-[11px] font-bold transition ${
                          alreadyMatched
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300 cursor-default'
                            : 'bg-slate-900 dark:bg-emerald-600 text-white hover:bg-emerald-600'
                        }`}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {alreadyMatched ? "Qo'llangan" : `-${it.recommended_discount_percent}% qo'llash`}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* 2. Interactive Discount Simulator Slider (Elasticity -6) */}
      <div className="bg-white rounded-2xl border border-indigo-200 dark:border-indigo-900 p-4 sm:p-5 shadow-sm space-y-5 mizan-card">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-bold text-slate-900 text-base flex items-center gap-2">
              <Sliders className="w-5 h-5 text-indigo-600" /> Chegirma simulyatori (Elastiklik E = -6, Soliq narxi o'zgarmas)
            </h3>
            <p className="text-xs text-slate-500">
              Faqat chegirma foizini (0%–30%) suring — Soliq asosiy narxini o'zgartirmasdan eng foydali adolatli chegirmani toping.
            </p>
          </div>
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {items.map((it) => (
              <button
                key={it.product_code}
                type="button"
                onClick={() => setSelectedCode(it.product_code)}
                className={`shrink-0 px-2.5 py-1.5 rounded-xl text-xs font-bold border transition ${
                  it.product_code === activeItem.product_code
                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-indigo-300'
                }`}
              >
                {it.icon} {it.product_name_uz}
              </button>
            ))}
          </div>
        </div>

        {/* Simulated Discount & Resulting Sale Price */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 rounded-2xl p-4 border border-slate-200">
          <div>
            <div className="text-xs text-slate-500 flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5" />
              Soliq asosiy narxi: <strong>{formatUzs(activeItem.soliq_base_price_uzs)}</strong> • Chegirma:{' '}
              <strong className="text-rose-600">-{simDiscountPct}%</strong>
            </div>
            <div className="text-3xl font-black text-slate-900 mt-0.5">
              {formatUzs(simPrice)}{' '}
              <span className="text-sm font-bold text-rose-600">(-{simDiscountPct}%)</span>
            </div>
            <span className={`inline-block mt-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${sim.zone.cls}`}>
              {sim.zone.label}
            </span>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setSimDiscountPct(activeItem.best_fair_discount_percent)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-100 dark:bg-amber-900/50 text-amber-950 dark:text-amber-200 border border-amber-300 dark:border-amber-700 text-xs font-bold hover:bg-amber-200"
            >
              <Sparkles className="w-4 h-4" /> Eng yaxshi chegirma: -{activeItem.best_fair_discount_percent}%
            </button>
            <button
              type="button"
              disabled={busyCode === activeItem.product_code}
              onClick={() => handleApplyDiscount(activeItem.product_code, simDiscountPct)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 shadow-sm"
            >
              <Zap className="w-4 h-4" /> -{simDiscountPct}% chegirmani qo'llash
            </button>
          </div>
        </div>

        {/* Color-Zoned Scale with Competitor Markers & Discount Slider */}
        <div className="pt-10 pb-8 px-2 relative">
          {activeItem.competitors.slice(0, 4).map((comp, idx) => {
            const left = toPercent(comp.price_uzs);
            return (
              <div
                key={comp.store_id}
                style={{ left: `${left}%` }}
                className="absolute -translate-x-1/2 top-0 flex flex-col items-center pointer-events-none"
              >
                <div
                  className={`px-1.5 py-0.5 rounded text-[9px] font-bold whitespace-nowrap shadow-sm border ${
                    idx % 2 === 0
                      ? 'bg-slate-900 text-white border-slate-700'
                      : 'bg-white text-slate-800 border-slate-300'
                  }`}
                >
                  {comp.store_name.split(' ')[0]} {Math.round(comp.price_uzs / 100) / 10}k
                </div>
                <div className="w-0.5 h-5 bg-slate-400" />
              </div>
            );
          })}

          <div
            style={{ left: `${toPercent(activeItem.best_fair_price_uzs)}%` }}
            className="absolute -translate-x-1/2 bottom-0 flex flex-col items-center pointer-events-none"
          >
            <div className="w-0.5 h-4 bg-emerald-600" />
            <div className="px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-extrabold whitespace-nowrap shadow">
              ★ Adolatli chegirma (-{activeItem.best_fair_discount_percent}% = {formatUzs(activeItem.best_fair_price_uzs)})
            </div>
          </div>

          <div className="relative h-4 rounded-full bg-gradient-to-r from-emerald-500 via-amber-400 to-rose-600 shadow-inner">
            <input
              type="range"
              min={0}
              max={activeItem.max_discount_percent || 30}
              step={1}
              value={activeItem.max_discount_percent - simDiscountPct}
              onChange={(e) => setSimDiscountPct((activeItem.max_discount_percent || 30) - Number(e.target.value))}
              className="mizan-slider absolute inset-0 w-full h-4 m-0"
            />
          </div>

          <div className="flex justify-between text-[10px] font-mono text-slate-400 mt-1.5">
            <span>-30% ({formatUzs(scaleMin)})</span>
            <span>Bozor o'rtachasi: {formatUzs(activeItem.market_avg_uzs)}</span>
            <span>0% Soliq narxi ({formatUzs(scaleMax)})</span>
          </div>
        </div>

        {/* Live KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <div className="text-[11px] font-semibold text-slate-500">Prognoz kunlik savdo (E = -6)</div>
            <div className="text-2xl font-black text-slate-900 mt-1">{sim.simulated.units} dona / kun</div>
            <div className="text-xs mt-0.5 text-slate-600">
              Tushum: <strong>{formatUzs(sim.simulated.revenue)}</strong>{' '}
              <span className={sim.pctUnitsDelta >= 0 ? 'text-emerald-600 font-bold' : 'text-rose-600 font-bold'}>
                ({sim.pctUnitsDelta >= 0 ? '+' : ''}
                {sim.pctUnitsDelta}%)
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/40 p-3.5">
            <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">Kunlik sof foyda</div>
            <div className="text-2xl font-black text-emerald-800 dark:text-emerald-200 mt-1">
              {formatUzs(sim.simulated.profit)}
            </div>
            <div className="text-xs mt-0.5 text-slate-600">
              Hozirgi chegirmaga nisbatan:{' '}
              <strong className={sim.profitDelta >= 0 ? 'text-emerald-700' : 'text-rose-600'}>
                {sim.profitDelta >= 0 ? '+' : ''}
                {formatUzs(sim.profitDelta)}
              </strong>
            </div>
          </div>

          <div className="rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/60 dark:bg-indigo-950/40 p-3.5">
            <div className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-300">
              Eng yaxshi adolatli chegirma
            </div>
            <div className="text-2xl font-black text-indigo-800 dark:text-indigo-200 mt-1">
              -{activeItem.best_fair_discount_percent}% ({formatUzs(activeItem.best_fair_price_uzs)})
            </div>
            <div className="text-xs mt-0.5 text-slate-600">
              Maksimal barqaror foyda: <strong>{formatUzs(sim.best.profit)}/kun</strong>
            </div>
          </div>
        </div>
      </div>

      {/* 3. Nearby Competitor Prices Comparison */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm space-y-3 mizan-card">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
            <Store className="w-4 h-4 text-amber-600" /> Yaqin raqobatchilar narxlari — {activeItem.icon} {activeItem.product_name_uz}
          </h3>
          <span className="text-xs text-slate-500">2 km radius ichidagi do'konlar</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {activeItem.competitors.map((comp) => {
            const diff = activeItem.my_price_uzs - comp.price_uzs;
            return (
              <div
                key={comp.store_id}
                className="rounded-xl border border-slate-200 p-3 flex items-center justify-between gap-2 bg-slate-50/60"
              >
                <div>
                  <div className="font-bold text-slate-900 text-xs flex items-center gap-1">
                    {comp.store_name}
                    {comp.honest_rating >= 80 && <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {comp.distance_km} km • Reyting: {comp.honest_rating}/100
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="font-extrabold text-slate-900 text-sm">{formatUzs(comp.price_uzs)}</div>
                  <div className={`text-[10px] font-bold ${diff > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                    {diff > 0 ? `Siz +${formatUzs(diff)} qimmat` : diff < 0 ? `Siz ${formatUzs(Math.abs(diff))} arzon` : 'Bir xil'}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
