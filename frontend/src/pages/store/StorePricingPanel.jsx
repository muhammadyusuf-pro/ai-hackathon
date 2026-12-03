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
  Award,
} from 'lucide-react';
import { api } from '../../api/client';
import { formatUzs } from '../../constants/uzbekistan';
import ProductIcon from '../../components/ProductIcon';

export default function StorePricingPanel({ storeId, pricingData, onRefresh, onToast }) {
  const items = pricingData?.items || [];
  const [selectedCode, setSelectedCode] = useState(items[0]?.product_code || 'milk');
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
      label: 'Adolatli va raqobatbardosh zona',
      cls: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800',
    };
    if (simPrice > activeItem.market_avg_uzs * 1.05) {
      zone = {
        label: "Bozordan qimmat — yuqoriroq chegirma tavsiya etiladi",
        cls: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800',
      };
    } else if (simPrice > activeItem.market_avg_uzs * 1.005) {
      zone = {
        label: "Bozor o'rtachasidan sal yuqori",
        cls: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800',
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

  const handleToggleStock = async (productCode, nextInStock) => {
    setBusyCode(`stock-${productCode}`);
    try {
      const res = await api.toggleStoreProductStock(storeId, productCode, nextInStock);
      onToast(res.message_uz);
      onRefresh();
    } catch (e) {
      onToast(e.message);
    } finally {
      setBusyCode('');
    }
  };

  const inStockCount = items.filter((it) => it.in_stock !== false).length;

  if (!activeItem || !sim) {
    return <div className="surface p-6 text-sm text-zinc-500">Narx ma'lumotlari yuklanmoqda...</div>;
  }

  const scaleMin = activeItem.slider_min_uzs;
  const scaleMax = activeItem.slider_max_uzs;
  const sliderSpan = Math.max(1, scaleMax - scaleMin);
  const toPercent = (price) => Math.max(2, Math.min(98, ((price - scaleMin) / sliderSpan) * 100));

  return (
    <div className="space-y-6 animate-fade-slide">
      {/* Subtle Soliq Integrity Strip */}
      <div className="surface px-4 py-3 text-xs text-zinc-600 dark:text-zinc-300 flex items-center gap-2.5">
        <span className="w-7 h-7 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
          <Lock className="w-3.5 h-3.5" />
        </span>
        <div>
          <strong className="text-zinc-900 dark:text-white">Soliq narx uyg'unligi:</strong>{' '}
          {pricingData.soliq_price_policy_uz}
        </div>
      </div>

      {/* 1. Soliq Price & Discount Table */}
      <section className="surface p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-extrabold text-zinc-950 dark:text-white text-base flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-emerald-600" /> Soliq narxlari, mavjudlik va chegirmalar
              </h3>
              <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-zinc-100 dark:bg-obsidian-800 text-zinc-700 dark:text-zinc-300 num">
                Mavjud: {inStockCount} / {items.length}
              </span>
            </div>
            <p className="text-xs text-zinc-500 mt-0.5">
              Asosiy narx Soliq tizimidan olingan (o'zgarmas). Mahsulot bor/yo'qligini belgilang va chegirma (%) qo'shing.
            </p>
          </div>
          <button
            type="button"
            disabled={busyCode === 'ALL'}
            onClick={handleApplyAll}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition disabled:opacity-50"
          >
            <CheckCheck className="w-4 h-4" />
            {busyCode === 'ALL' ? "Qo'llanilmoqda..." : "Barchasini qo'llash"}
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs min-w-[820px]">
            <thead>
              <tr className="border-b border-zinc-200 dark:border-obsidian-700 text-zinc-400 text-[11px] uppercase tracking-wider text-left">
                <th className="py-3 px-2 font-semibold">Mahsulot</th>
                <th className="py-3 px-2 font-semibold text-center">Mavjudlik</th>
                <th className="py-3 px-2 font-semibold text-right">
                  <span className="inline-flex items-center gap-1">
                    <Lock className="w-3 h-3" /> Soliq narxi
                  </span>
                </th>
                <th className="py-3 px-2 font-semibold text-center">Chegirma</th>
                <th className="py-3 px-2 font-semibold text-right">Sotuv narxi</th>
                <th className="py-3 px-2 font-semibold text-right">Bozor o'rt.</th>
                <th className="py-3 px-2 font-semibold text-right">Tavsiya</th>
                <th className="py-3 px-2 font-semibold text-right">Amal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-obsidian-800 num">
              {items.map((it) => {
                const isSelected = it.product_code === activeItem.product_code;
                const inStock = it.in_stock !== false;
                const alreadyMatched = it.discount_percent === it.recommended_discount_percent;
                return (
                  <tr
                    key={it.product_code}
                    onClick={() => setSelectedCode(it.product_code)}
                    className={`cursor-pointer transition ${
                      !inStock
                        ? 'opacity-55 bg-zinc-50/70 dark:bg-obsidian-850/60'
                        : isSelected
                        ? 'bg-emerald-50/60 dark:bg-emerald-950/25'
                        : 'hover:bg-zinc-50 dark:hover:bg-obsidian-850'
                    }`}
                  >
                    <td className="py-3 px-2">
                      <div className="flex items-center gap-2.5">
                        <ProductIcon code={it.product_code} size="sm" />
                        <div>
                          <div className="font-bold text-zinc-900 dark:text-white">{it.product_name_uz}</div>
                          <div className="text-[10px] text-zinc-400">{it.unit_uz}</div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-2 text-center" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        disabled={busyCode === `stock-${it.product_code}`}
                        onClick={() => handleToggleStock(it.product_code, !inStock)}
                        role="switch"
                        aria-checked={inStock}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition ${
                          inStock
                            ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                            : 'bg-zinc-100 dark:bg-obsidian-800 text-rose-600 dark:text-rose-400 border-zinc-200 dark:border-obsidian-700'
                        }`}
                      >
                        <span
                          className={`w-2 h-2 rounded-full ${
                            inStock ? 'bg-emerald-500' : 'bg-rose-500'
                          }`}
                        />
                        {inStock ? 'Bor' : 'Tugagan'}
                      </button>
                    </td>
                    <td className="py-3 px-2 text-right font-mono text-zinc-500">
                      {formatUzs(it.soliq_base_price_uzs)}
                    </td>
                    <td className="py-3 px-2 text-center">
                      {it.discount_percent > 0 ? (
                        <span className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 font-bold text-[11px]">
                          -{it.discount_percent}%
                        </span>
                      ) : (
                        <span className="text-zinc-400">0%</span>
                      )}
                    </td>
                    <td className="py-3 px-2 text-right font-extrabold text-zinc-950 dark:text-white">
                      {formatUzs(it.my_price_uzs)}
                    </td>
                    <td className="py-3 px-2 text-right text-zinc-500 font-medium">
                      {formatUzs(it.market_avg_uzs)}
                    </td>
                    <td className="py-3 px-2 text-right font-bold text-emerald-600 dark:text-emerald-400">
                      -{it.recommended_discount_percent}% · {formatUzs(it.recommended_price_uzs)}
                    </td>
                    <td className="py-3 px-2 text-right" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        disabled={!inStock || busyCode === it.product_code || alreadyMatched}
                        onClick={() => handleApplyDiscount(it.product_code, it.recommended_discount_percent)}
                        className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-[11px] font-semibold transition ${
                          !inStock
                            ? 'bg-zinc-100 dark:bg-obsidian-800 text-zinc-400 cursor-not-allowed'
                            : alreadyMatched
                            ? 'bg-zinc-100 dark:bg-obsidian-800 text-emerald-600 dark:text-emerald-400 cursor-default'
                            : 'bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 hover:opacity-90'
                        }`}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {!inStock ? 'Tugagan' : alreadyMatched ? "Qo'llangan" : `-${it.recommended_discount_percent}%`}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* 2. Elasticity (-6) Discount Simulator */}
      <section className="surface p-5 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
              Elastiklik modeli · E = -6
            </div>
            <h3 className="font-extrabold text-zinc-950 dark:text-white text-base flex items-center gap-2 mt-0.5">
              <Sliders className="w-4 h-4 text-zinc-400" /> Chegirma simulyatori
            </h3>
          </div>
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {items.map((it) => (
              <button
                key={it.product_code}
                type="button"
                onClick={() => setSelectedCode(it.product_code)}
                className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${
                  it.product_code === activeItem.product_code
                    ? 'bg-zinc-950 dark:bg-emerald-600 text-white border-transparent'
                    : 'bg-white dark:bg-obsidian-850 text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-obsidian-700'
                }`}
              >
                {it.product_name_uz}
              </button>
            ))}
          </div>
        </div>

        {/* Hero Simulated Price Readout */}
        <div className="surface-subtle p-4 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-xs text-zinc-500 flex items-center gap-1.5 num">
              <Lock className="w-3.5 h-3.5" />
              Soliq narxi: <strong className="text-zinc-800 dark:text-zinc-200">{formatUzs(activeItem.soliq_base_price_uzs)}</strong>
            </div>
            <div className="flex items-baseline gap-2.5 mt-1 num">
              <span className="text-3xl font-extrabold tracking-tight text-zinc-950 dark:text-white">
                {formatUzs(simPrice)}
              </span>
              <span className="text-sm font-bold text-emerald-600 dark:text-emerald-400">
                -{simDiscountPct}%
              </span>
            </div>
            <span className={`inline-block mt-2 px-2.5 py-0.5 rounded-md border text-[11px] font-semibold ${sim.zone.cls}`}>
              {sim.zone.label}
            </span>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setSimDiscountPct(activeItem.best_fair_discount_percent)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white dark:bg-obsidian-900 border border-zinc-200 dark:border-obsidian-700 text-zinc-800 dark:text-zinc-200 text-xs font-semibold hover:border-emerald-500 transition"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-500" /> Adolatli: -{activeItem.best_fair_discount_percent}%
            </button>
            <button
              type="button"
              disabled={busyCode === activeItem.product_code}
              onClick={() => handleApplyDiscount(activeItem.product_code, simDiscountPct)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition"
            >
              <Zap className="w-3.5 h-3.5" /> -{simDiscountPct}% qo'llash
            </button>
          </div>
        </div>

        {/* Color-Zoned Scale with Competitor Pins */}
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
                  className={`px-2 py-0.5 rounded-md text-[10px] font-semibold whitespace-nowrap border num ${
                    idx % 2 === 0
                      ? 'bg-zinc-900 text-white border-zinc-800'
                      : 'bg-white dark:bg-obsidian-800 text-zinc-700 dark:text-zinc-200 border-zinc-200 dark:border-obsidian-700'
                  }`}
                >
                  {comp.store_name.split(' ')[0]} · {Math.round(comp.price_uzs / 100) / 10}k
                </div>
                <div className="w-px h-5 bg-zinc-300 dark:bg-zinc-600" />
              </div>
            );
          })}

          <div
            style={{ left: `${toPercent(activeItem.best_fair_price_uzs)}%` }}
            className="absolute -translate-x-1/2 bottom-0 flex flex-col items-center pointer-events-none"
          >
            <div className="w-px h-4 bg-emerald-600" />
            <div className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-bold whitespace-nowrap shadow-sm num">
              <Award className="w-3 h-3" /> Optimal (-{activeItem.best_fair_discount_percent}%)
            </div>
          </div>

          <div className="relative h-3.5 rounded-full bg-gradient-to-r from-emerald-500 via-amber-400 to-rose-500">
            <input
              type="range"
              min={0}
              max={activeItem.max_discount_percent || 30}
              step={1}
              value={activeItem.max_discount_percent - simDiscountPct}
              onChange={(e) => setSimDiscountPct((activeItem.max_discount_percent || 30) - Number(e.target.value))}
              className="mizan-slider absolute inset-0 w-full h-3.5 m-0"
            />
          </div>

          <div className="flex justify-between text-[11px] font-mono text-zinc-400 mt-2 num">
            <span>-30% ({formatUzs(scaleMin)})</span>
            <span>Bozor: {formatUzs(activeItem.market_avg_uzs)}</span>
            <span>0% Soliq ({formatUzs(scaleMax)})</span>
          </div>
        </div>

        {/* 3 Clean Result Metrics */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 num">
          <div className="surface-subtle p-4">
            <div className="text-[11px] font-medium text-zinc-500">Prognoz kunlik savdo</div>
            <div className="text-2xl font-extrabold text-zinc-950 dark:text-white mt-1">
              {sim.simulated.units} <span className="text-xs font-medium text-zinc-400">dona/kun</span>
            </div>
            <div className="text-xs mt-1 text-zinc-500">
              Tushum: <strong className="text-zinc-800 dark:text-zinc-200">{formatUzs(sim.simulated.revenue)}</strong>{' '}
              <span className={sim.pctUnitsDelta >= 0 ? 'text-emerald-600 font-bold' : 'text-rose-600 font-bold'}>
                ({sim.pctUnitsDelta >= 0 ? '+' : ''}
                {sim.pctUnitsDelta}%)
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-emerald-200/80 dark:border-emerald-900 bg-emerald-50/50 dark:bg-emerald-950/25 p-4">
            <div className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">Kunlik sof foyda</div>
            <div className="text-2xl font-extrabold text-emerald-700 dark:text-emerald-300 mt-1">
              {formatUzs(sim.simulated.profit)}
            </div>
            <div className="text-xs mt-1 text-zinc-500">
              Farq:{' '}
              <strong className={sim.profitDelta >= 0 ? 'text-emerald-600' : 'text-rose-600'}>
                {sim.profitDelta >= 0 ? '+' : ''}
                {formatUzs(sim.profitDelta)}
              </strong>
            </div>
          </div>

          <div className="surface-subtle p-4">
            <div className="text-[11px] font-medium text-zinc-500">Eng yaxshi adolatli chegirma</div>
            <div className="text-2xl font-extrabold text-zinc-950 dark:text-white mt-1">
              -{activeItem.best_fair_discount_percent}%
            </div>
            <div className="text-xs mt-1 text-zinc-500">
              Narx: <strong className="text-zinc-800 dark:text-zinc-200">{formatUzs(activeItem.best_fair_price_uzs)}</strong>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Nearby Competitor Prices */}
      <section className="surface p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-bold text-zinc-950 dark:text-white text-sm flex items-center gap-2">
            <Store className="w-4 h-4 text-zinc-400" /> Yaqin raqobatchilar — {activeItem.product_name_uz}
          </h3>
          <span className="text-xs text-zinc-400">2 km radius</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 num">
          {activeItem.competitors.map((comp) => {
            const diff = activeItem.my_price_uzs - comp.price_uzs;
            return (
              <div key={comp.store_id} className="surface-subtle p-3.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-bold text-zinc-900 dark:text-white text-xs flex items-center gap-1.5 truncate">
                    <span className="truncate">{comp.store_name}</span>
                    {comp.honest_rating >= 80 && <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />}
                  </div>
                  <div className="text-[11px] text-zinc-400 mt-0.5">
                    {comp.distance_km} km · Reyting {comp.honest_rating}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="font-extrabold text-zinc-950 dark:text-white text-sm">{formatUzs(comp.price_uzs)}</div>
                  <div className={`text-[10px] font-semibold ${diff > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                    {diff > 0 ? `+${formatUzs(diff)}` : diff < 0 ? `-${formatUzs(Math.abs(diff))}` : 'Bir xil'}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
