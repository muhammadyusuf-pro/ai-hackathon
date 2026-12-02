import React from 'react';
import { MapPin, ArrowUpRight, ArrowDownRight } from 'lucide-react';
import { formatUzs } from '../constants/uzbekistan';
import ProductIcon from './ProductIcon';

function getTileTone(vsNationalPct, pct30d) {
  if (pct30d >= 8 || vsNationalPct >= 5) {
    return {
      card: 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-200 dark:border-rose-900/70',
      delta: 'text-rose-600 dark:text-rose-400',
    };
  }
  if (vsNationalPct >= 1.5 || pct30d >= 4) {
    return {
      card: 'bg-amber-50/60 dark:bg-amber-950/25 border-amber-200/80 dark:border-amber-900/60',
      delta: 'text-amber-700 dark:text-amber-400',
    };
  }
  if (vsNationalPct <= -2.5) {
    return {
      card: 'bg-emerald-50/60 dark:bg-emerald-950/25 border-emerald-200/80 dark:border-emerald-900/60',
      delta: 'text-emerald-700 dark:text-emerald-400',
    };
  }
  return {
    card: 'bg-zinc-50/80 dark:bg-obsidian-850 border-zinc-200/80 dark:border-obsidian-700/80',
    delta: 'text-zinc-600 dark:text-zinc-400',
  };
}

export default function UzbekistanTileMap({ data, selectedRegionCode, onSelectRegion }) {
  if (!data || !data.regions?.length) {
    return <div className="surface p-6 text-sm text-zinc-500">Hududiy narxlar yuklanmoqda...</div>;
  }

  const orderedRegions = [...data.regions].sort((a, b) => {
    if (a.is_user_region && !b.is_user_region) return -1;
    if (!a.is_user_region && b.is_user_region) return 1;
    return a.name_uz.localeCompare(b.name_uz);
  });

  return (
    <div className="surface p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <ProductIcon code={data.product.code} />
          <div>
            <h3 className="font-bold text-zinc-950 dark:text-white text-[15px] tracking-tight">
              O'zbekiston bo'ylab o'rtacha narxlar — {data.product.name_uz} ({data.product.unit_uz})
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 num">
              Respublika o'rtachasi: <strong className="text-zinc-800 dark:text-zinc-200">{formatUzs(data.national_avg_uzs)}</strong> · {data.latest_month} · Sizning hududingiz birinchi o'rinda
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3 text-[11px] text-zinc-500 dark:text-zinc-400">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-500" /> Arzonroq
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-amber-500" /> Yuqoriroq
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-rose-500" /> Keskin o'sish
          </span>
        </div>
      </div>

      {/* 14 Regions Grid — User's Current Region ALWAYS First */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-7 gap-2.5">
        {orderedRegions.map((region) => {
          const tone = getTileTone(region.vs_national_pct, region.pct_change_30d);
          const isSelected = selectedRegionCode === region.code;
          return (
            <button
              key={region.code}
              type="button"
              onClick={() => onSelectRegion?.(region.code)}
              className={`text-left rounded-xl border p-3 transition-all hover:shadow-sm ${tone.card} ${
                region.is_user_region
                  ? 'col-span-2 ring-2 ring-emerald-600/80 dark:ring-emerald-500/80'
                  : isSelected
                  ? 'ring-2 ring-zinc-900 dark:ring-white'
                  : ''
              }`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate flex items-center gap-1">
                  {region.is_user_region && <MapPin className="w-3.5 h-3.5 text-emerald-600 shrink-0" />}
                  {region.name_uz}
                </span>
                {region.is_user_region ? (
                  <span className="px-2 py-0.5 rounded-md bg-emerald-600 text-white text-[9px] font-bold uppercase tracking-wide shrink-0">
                    Sizning hududingiz
                  </span>
                ) : (
                  <span className="text-[10px] font-mono text-zinc-400">{region.code}</span>
                )}
              </div>

              <div className="text-[15px] font-extrabold text-zinc-950 dark:text-white mt-1.5 num">
                {formatUzs(region.avg_price_uzs)}
              </div>

              <div className="flex items-center justify-between text-[11px] mt-1 num">
                <span className={`inline-flex items-center font-semibold ${tone.delta}`}>
                  {region.pct_change_30d >= 0 ? (
                    <ArrowUpRight className="w-3 h-3 mr-0.5" />
                  ) : (
                    <ArrowDownRight className="w-3 h-3 mr-0.5" />
                  )}
                  {region.pct_change_30d > 0 ? '+' : ''}
                  {region.pct_change_30d}%
                </span>
                <span className="text-zinc-400 text-[10px]">
                  {region.vs_national_pct > 0 ? '+' : ''}
                  {region.vs_national_pct}%
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
