import React from 'react';
import { MapPin } from 'lucide-react';
import { formatUzs } from '../constants/uzbekistan';

function getTileColors(vsNationalPct, pct30d) {
  if (pct30d >= 8 || vsNationalPct >= 5) {
    return 'bg-rose-100 border-rose-400 text-rose-950 dark:bg-rose-950/60 dark:border-rose-700 dark:text-rose-100';
  }
  if (vsNationalPct >= 1.5 || pct30d >= 4) {
    return 'bg-amber-50 border-amber-300 text-amber-950 dark:bg-amber-950/50 dark:border-amber-700 dark:text-amber-100';
  }
  if (vsNationalPct <= -2.5) {
    return 'bg-emerald-100 border-emerald-400 text-emerald-950 dark:bg-emerald-950/50 dark:border-emerald-700 dark:text-emerald-100';
  }
  return 'bg-slate-50 border-slate-300 text-slate-900 dark:bg-slate-800/70 dark:border-slate-700 dark:text-slate-100';
}

export default function UzbekistanTileMap({ data, selectedRegionCode, onSelectRegion }) {
  if (!data || !data.regions?.length) {
    return <div className="p-4 text-sm text-slate-500">Hududiy narxlar yuklanmoqda...</div>;
  }

  // Ensure the user's current region ALWAYS appears FIRST in the ordered display
  const orderedRegions = [...data.regions].sort((a, b) => {
    if (a.is_user_region && !b.is_user_region) return -1;
    if (!a.is_user_region && b.is_user_region) return 1;
    return a.name_uz.localeCompare(b.name_uz);
  });

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-semibold text-slate-900 text-base">
            O'zbekiston bo'ylab o'rtacha narxlar — {data.product.icon} {data.product.name_uz} ({data.product.unit_uz})
          </h3>
          <p className="text-xs text-slate-500">
            Respublika o'rtachasi: <span className="font-semibold text-slate-800">{formatUzs(data.national_avg_uzs)}</span> • Oy: {data.latest_month} • Birinchi o'rinda sizning hududingiz
          </p>
        </div>
        <div className="flex items-center gap-2 text-[11px] text-slate-600">
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded bg-emerald-400 inline-block" /> O'rtachadan arzon
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded bg-amber-300 inline-block" /> Yuqoriroq
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded bg-rose-500 inline-block" /> Keskin o'sish
          </span>
        </div>
      </div>

      {/* Responsive 14-Region Tile Grid — User's current region is ALWAYS #1 first! */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-7 gap-2">
        {orderedRegions.map((region) => {
          const colorCls = getTileColors(region.vs_national_pct, region.pct_change_30d);
          const isSpike = region.pct_change_30d >= 8;
          const isSelected = selectedRegionCode === region.code;
          return (
            <button
              key={region.code}
              type="button"
              onClick={() => onSelectRegion?.(region.code)}
              className={`text-left rounded-xl border p-2.5 transition hover:shadow-md hover:scale-[1.02] ${colorCls} ${
                region.is_user_region
                  ? 'col-span-2 sm:col-span-2 lg:col-span-2 ring-2 ring-emerald-600 ring-offset-1 dark:ring-offset-slate-900'
                  : isSelected
                  ? 'ring-2 ring-indigo-600 ring-offset-1 dark:ring-offset-slate-900'
                  : isSpike
                  ? 'ring-2 ring-rose-500 ring-offset-1 dark:ring-offset-slate-900'
                  : ''
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] font-bold tracking-tight truncate flex items-center gap-1">
                  {region.is_user_region && <MapPin className="w-3.5 h-3.5 text-emerald-600 shrink-0" />}
                  {region.name_uz}
                </span>
                {region.is_user_region ? (
                  <span className="px-1.5 py-0.5 rounded-full bg-emerald-600 text-white text-[9px] font-extrabold shrink-0">
                    Sizning hududingiz
                  </span>
                ) : (
                  <span className="text-[10px] font-mono opacity-60">{region.code}</span>
                )}
              </div>
              <div className="text-sm font-extrabold mt-1">{formatUzs(region.avg_price_uzs)}</div>
              <div className="flex items-center justify-between text-[10px] mt-1 font-medium">
                <span>
                  30k:{' '}
                  <strong className={region.pct_change_30d >= 6 ? 'text-rose-700 dark:text-rose-300' : ''}>
                    {region.pct_change_30d > 0 ? '+' : ''}
                    {region.pct_change_30d}%
                  </strong>
                </span>
                <span className="opacity-75">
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
