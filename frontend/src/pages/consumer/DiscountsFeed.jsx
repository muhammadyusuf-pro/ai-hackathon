import React, { useEffect, useState } from 'react';
import { Clock, Tag, ShieldCheck, RefreshCw } from 'lucide-react';
import { api } from '../../api/client';
import { formatUzs } from '../../constants/uzbekistan';
import ProductIcon from '../../components/ProductIcon';

export default function DiscountsFeed() {
  const [data, setData] = useState({ near_expiry_deals: [], active_discounts: [] });
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    api
      .getDiscounts()
      .then(setData)
      .catch(console.error)
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  return (
    <div className="space-y-6">
      {/* Near-Expiry Deals */}
      <section className="surface p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-600 dark:text-amber-400">
              Isrofga qarshi takliflar
            </div>
            <h2 className="font-extrabold text-zinc-950 dark:text-white text-base flex items-center gap-2 mt-0.5">
              <Clock className="w-4 h-4 text-amber-600" /> Muddati yaqin chegirmalar
            </h2>
          </div>
          <button
            type="button"
            onClick={load}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-100 dark:bg-obsidian-800 text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200/70 transition"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Yangilash
          </button>
        </div>

        {loading ? (
          <div className="text-sm text-zinc-500 py-6">Yuklanmoqda...</div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {data.near_expiry_deals.map((item) => (
              <div key={item.id} className="surface-subtle p-4 space-y-3 mizan-card">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <ProductIcon code={item.product_code} />
                    <div className="min-w-0">
                      <div className="font-bold text-zinc-950 dark:text-white text-sm truncate">
                        {item.product_name_uz}
                      </div>
                      <div className="text-xs text-zinc-500 truncate">
                        {item.store_name} · {item.district}
                      </div>
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded-md bg-rose-600 text-white text-xs font-bold shrink-0 num">
                    -{item.discount_percent}%
                  </span>
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-zinc-200/70 dark:border-obsidian-700 num">
                  <div>
                    <span className="text-base font-extrabold text-emerald-600 dark:text-emerald-400">
                      {formatUzs(item.discounted_price_uzs)}
                    </span>
                    <span className="text-xs line-through text-zinc-400 ml-2">
                      {formatUzs(item.regular_price_uzs)}
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                    <Clock className="w-3 h-3" /> {item.days_left} kun
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Active Store Discounts */}
      <section className="surface p-5 space-y-4">
        <h3 className="font-extrabold text-zinc-950 dark:text-white text-base flex items-center gap-2">
          <Tag className="w-4 h-4 text-emerald-600" /> Barcha joriy chegirmalar ({data.active_discounts.length})
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {data.active_discounts.map((item) => (
            <div key={item.id} className="surface-subtle p-4 space-y-3 mizan-card">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <ProductIcon code={item.product_code} />
                  <div className="min-w-0">
                    <div className="font-bold text-zinc-950 dark:text-white text-sm truncate">
                      {item.product_name_uz}
                    </div>
                    <div className="flex items-center gap-1.5 text-xs text-zinc-500 mt-0.5">
                      <span className="truncate">{item.store_name}</span>
                      {item.is_honest_price && <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />}
                    </div>
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-md bg-emerald-600 text-white text-xs font-bold shrink-0 num">
                  -{item.discount_percent}%
                </span>
              </div>
              <div className="flex items-baseline gap-2 num pt-2 border-t border-zinc-200/70 dark:border-obsidian-700">
                <span className="text-base font-extrabold text-zinc-950 dark:text-white">
                  {formatUzs(item.discounted_price_uzs)}
                </span>
                <span className="text-xs line-through text-zinc-400">
                  {formatUzs(item.regular_price_uzs)}
                </span>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
