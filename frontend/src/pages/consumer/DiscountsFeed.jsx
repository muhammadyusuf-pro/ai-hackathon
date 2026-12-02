import React, { useEffect, useState } from 'react';
import { Clock, Tag, ShieldCheck, RefreshCw } from 'lucide-react';
import { api } from '../../api/client';
import { formatUzs } from '../../constants/uzbekistan';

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
      {/* Near-Expiry Deals Section */}
      <div className="bg-gradient-to-br from-amber-50 to-orange-50 rounded-2xl border border-amber-200 p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div>
            <h3 className="font-bold text-amber-950 text-base flex items-center gap-2">
              <Clock className="w-5 h-5 text-amber-600" /> Muddati yaqin chegirmalar (Isrofgarchilikka qarshi)
            </h3>
            <p className="text-xs text-amber-800 mt-0.5">
              Do'konlar yaroqlilik muddati 1–3 kun qolgan tovarlarni katta chegirmada qonuniy sotadi.
            </p>
          </div>
          <button
            type="button"
            onClick={load}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-amber-300 text-xs font-medium text-amber-900 hover:bg-amber-100"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Yangilash
          </button>
        </div>

        {loading ? (
          <div className="text-sm text-amber-800 py-4">Yuklanmoqda...</div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {data.near_expiry_deals.map((item) => (
              <div key={item.id} className="bg-white rounded-xl border border-amber-200 p-3.5 shadow-sm">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-lg mr-1">{item.icon}</span>
                    <span className="font-bold text-slate-900 text-sm">{item.product_name_uz}</span>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {item.store_name} • {item.district}
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded-lg bg-rose-600 text-white text-xs font-extrabold shrink-0">
                    -{item.discount_percent}%
                  </span>
                </div>
                <div className="flex items-baseline justify-between mt-3">
                  <div>
                    <span className="text-base font-extrabold text-emerald-700">
                      {formatUzs(item.discounted_price_uzs)}
                    </span>
                    <span className="text-xs line-through text-slate-400 ml-2">
                      {formatUzs(item.regular_price_uzs)}
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[11px] font-semibold">
                    <Clock className="w-3 h-3" /> {item.days_left} kun qoldi
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* All Store Discounts */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm">
        <h3 className="font-bold text-slate-900 text-base flex items-center gap-2 mb-3">
          <Tag className="w-5 h-5 text-emerald-600" /> Barcha joriy chegirmalar ({data.active_discounts.length})
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {data.active_discounts.map((item) => (
            <div key={item.id} className="rounded-xl border border-slate-200 p-3.5 hover:border-emerald-300 transition">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-bold text-slate-900 text-sm">
                    {item.icon} {item.product_name_uz}
                  </div>
                  <div className="flex items-center gap-1.5 mt-1">
                    <span className="text-xs text-slate-600 font-medium">{item.store_name}</span>
                    {item.is_honest_price && (
                      <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded-full">
                        <ShieldCheck className="w-3 h-3" /> Halol narx
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">{item.district}</div>
                </div>
                <span className="px-2 py-0.5 rounded-lg bg-emerald-600 text-white text-xs font-bold shrink-0">
                  -{item.discount_percent}%
                </span>
              </div>
              <div className="mt-3 flex items-baseline gap-2">
                <span className="text-base font-extrabold text-slate-900">
                  {formatUzs(item.discounted_price_uzs)}
                </span>
                <span className="text-xs line-through text-slate-400">
                  {formatUzs(item.regular_price_uzs)}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
