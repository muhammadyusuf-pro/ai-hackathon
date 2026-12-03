import React, { useEffect, useState, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  MapPin,
  Navigation,
  ShieldCheck,
  AlertTriangle,
  ExternalLink,
  LocateFixed,
  ShoppingBag,
  Plus,
  Minus,
  X,
  ArrowUpNarrowWide,
  SlidersHorizontal,
  Tag,
  Award,
} from 'lucide-react';
import { api } from '../../api/client';
import { formatUzs } from '../../constants/uzbekistan';
import ProductIcon from '../../components/ProductIcon';
import UzbekistanTileMap from '../../components/UzbekistanTileMap';
import NearbyStoresMap from '../../components/NearbyStoresMap';

export default function ConsumerHome({ location, onRequestGeo, onStartComplaint }) {
  const [products, setProducts] = useState([]);
  const [basket, setBasket] = useState({ milk: 1, bread: 2, eggs: 1 });
  const [mapProduct, setMapProduct] = useState('milk');

  // Default ascending order: least total basket price first
  const [sortOrder, setSortOrder] = useState('total_asc');
  const [radiusKm, setRadiusKm] = useState(2.0);
  const [minRating, setMinRating] = useState(0);
  const [discountsOnly, setDiscountsOnly] = useState(false);

  const [regionalData, setRegionalData] = useState(null);
  const [selectedRegionCode, setSelectedRegionCode] = useState('TSH');
  const [regionalCheapest, setRegionalCheapest] = useState(null);
  const [nearbyData, setNearbyData] = useState(null);
  const [selectedStore, setSelectedStore] = useState(null);
  const [mapModalStore, setMapModalStore] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.getProducts().then(setProducts).catch(console.error);
  }, []);

  const basketParam = useMemo(() => {
    const entries = Object.entries(basket).filter(([, qty]) => qty > 0);
    if (!entries.length) return 'milk:1';
    return entries.map(([code, qty]) => `${code}:${qty}`).join(',');
  }, [basket]);

  useEffect(() => {
    api
      .getRegionalPrices(mapProduct, location.lat, location.lon)
      .then((res) => {
        setRegionalData(res);
        if (res.user_region_code) {
          setSelectedRegionCode((prev) => prev || res.user_region_code);
        }
      })
      .catch(console.error);
  }, [mapProduct, location.lat, location.lon]);

  useEffect(() => {
    api.getRegionalCheapest(selectedRegionCode).then(setRegionalCheapest).catch(console.error);
  }, [selectedRegionCode]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .getNearbyStores(basketParam, location.lat, location.lon, {
        radiusKm,
        minRating,
        discountsOnly,
        sort: sortOrder,
      })
      .then((nb) => {
        if (!active) return;
        setNearbyData(nb);
      })
      .catch(console.error)
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [basketParam, location.lat, location.lon, radiusKm, minRating, discountsOnly, sortOrder]);

  const toggleProduct = (code) => {
    setMapProduct(code);
    setBasket((prev) => {
      const next = { ...prev };
      if (next[code]) {
        if (Object.keys(next).length > 1) delete next[code];
      } else {
        next[code] = 1;
      }
      return next;
    });
  };

  const changeQty = (code, delta) => {
    setBasket((prev) => {
      const cur = prev[code] || 0;
      const updated = cur + delta;
      const next = { ...prev };
      if (updated <= 0) {
        if (Object.keys(next).length > 1) delete next[code];
      } else {
        next[code] = Math.min(20, updated);
      }
      return next;
    });
  };

  const handleOpenDirections = (store) => {
    setSelectedStore(store);
    setMapModalStore(store);
    api.trackStoreView(store.store_id, mapProduct).catch(() => {});
  };

  const totalItemsCount = Object.values(basket).reduce((a, b) => a + b, 0);

  return (
    <div className="space-y-6">
      {/* Compact Location Strip */}
      <div className="surface px-4 py-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 text-sm">
          <span className="w-7 h-7 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
            <MapPin className="w-4 h-4" />
          </span>
          <span className="font-semibold text-zinc-900 dark:text-zinc-100">{location.label}</span>
          <span className="text-xs text-zinc-400 font-mono hidden sm:inline">
            {location.lat.toFixed(4)}, {location.lon.toFixed(4)}
          </span>
        </div>
        <button
          type="button"
          onClick={onRequestGeo}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:text-emerald-700 dark:hover:text-emerald-400 px-3 py-1.5 rounded-lg bg-zinc-100 dark:bg-obsidian-800 transition"
        >
          <LocateFixed className="w-3.5 h-3.5" /> Joylashuvni yangilash
        </button>
      </div>

      {/* Multi-Product Shopping Basket Builder */}
      <section className="surface p-5 space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
              Savat taqqoslash
            </div>
            <h2 className="text-lg font-extrabold tracking-tight text-zinc-950 dark:text-white flex items-center gap-2 mt-0.5">
              <ShoppingBag className="w-5 h-5 text-zinc-400" /> Xarid ro'yxatingiz ({totalItemsCount} dona)
            </h2>
          </div>

          {nearbyData && nearbyData.count > 0 && (
            <div className="flex items-center gap-4 text-xs num bg-zinc-50 dark:bg-obsidian-850 px-4 py-2 rounded-xl border border-zinc-200/80 dark:border-obsidian-700">
              <div>
                <span className="text-zinc-500">Eng arzon: </span>
                <strong className="text-emerald-600 dark:text-emerald-400 text-sm">
                  {formatUzs(nearbyData.min_basket_uzs)}
                </strong>
              </div>
              <span className="h-3.5 w-px bg-zinc-200 dark:bg-obsidian-700" />
              <div>
                <span className="text-zinc-500">Farq: </span>
                <strong className="text-zinc-900 dark:text-zinc-100">
                  {formatUzs(nearbyData.max_basket_uzs - nearbyData.min_basket_uzs)}
                </strong>
              </div>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {products.map((p) => {
            const qty = basket[p.code] || 0;
            const selected = qty > 0;
            return (
              <div
                key={p.code}
                className={`rounded-xl border p-3 transition-all flex flex-col justify-between gap-3 ${
                  selected
                    ? 'bg-emerald-50/50 dark:bg-emerald-950/25 border-emerald-500/70 ring-1 ring-emerald-500/20'
                    : 'bg-white dark:bg-obsidian-850 border-zinc-200/80 dark:border-obsidian-700 hover:border-zinc-300 dark:hover:border-obsidian-600'
                }`}
              >
                <button
                  type="button"
                  onClick={() => toggleProduct(p.code)}
                  className="text-left flex items-center gap-2.5"
                >
                  <ProductIcon code={p.code} size="sm" />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-zinc-900 dark:text-zinc-100 truncate">{p.name_uz}</div>
                    <div className="text-[10px] text-zinc-400">{p.unit_uz}</div>
                  </div>
                </button>

                {selected ? (
                  <div className="flex items-center justify-between gap-1 pt-2 border-t border-emerald-200/60 dark:border-emerald-900/50">
                    <button
                      type="button"
                      onClick={() => changeQty(p.code, -1)}
                      className="w-7 h-7 rounded-lg bg-white dark:bg-obsidian-900 border border-zinc-200 dark:border-obsidian-700 flex items-center justify-center text-zinc-700 dark:text-zinc-200 hover:border-emerald-500"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="text-xs font-bold text-zinc-900 dark:text-white num">{qty}</span>
                    <button
                      type="button"
                      onClick={() => changeQty(p.code, 1)}
                      className="w-7 h-7 rounded-lg bg-emerald-600 text-white flex items-center justify-center hover:bg-emerald-700"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => toggleProduct(p.code)}
                    className="text-[11px] font-semibold text-zinc-500 hover:text-emerald-600 dark:text-zinc-400 dark:hover:text-emerald-400 text-left"
                  >
                    + Qo'shish
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Nearby Stores Basket Sum Comparison + Filters + Map */}
      <section className="surface p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-extrabold tracking-tight text-zinc-950 dark:text-white">
              Yaqin do'konlar — umumiy savat narxi ({nearbyData?.count ?? 0} ta · {radiusKm} km)
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Eng arzon umumiy savatdan o'sish tartibida · Reyting faol shikoyatlar soniga bog'liq
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1 bg-zinc-100 dark:bg-obsidian-850 p-1 rounded-xl border border-zinc-200/80 dark:border-obsidian-700 text-xs">
            <ArrowUpNarrowWide className="w-3.5 h-3.5 text-zinc-400 ml-1.5" />
            {[
              { id: 'total_asc', label: 'Eng arzon' },
              { id: 'distance_asc', label: 'Eng yaqin' },
              { id: 'rating_desc', label: 'Reyting' },
              { id: 'discount_desc', label: 'Chegirma' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSortOrder(opt.id)}
                className={`px-2.5 py-1 rounded-lg font-semibold transition ${
                  sortOrder === opt.id
                    ? 'bg-white dark:bg-obsidian-800 text-zinc-950 dark:text-white shadow-sm'
                    : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Clean Filter Strip */}
        <div className="surface-subtle px-3.5 py-2.5 flex flex-wrap items-center gap-3 text-xs">
          <span className="inline-flex items-center gap-1.5 font-semibold text-zinc-600 dark:text-zinc-300">
            <SlidersHorizontal className="w-3.5 h-3.5 text-emerald-600" /> Filtrlar
          </span>

          <select
            value={minRating}
            onChange={(e) => setMinRating(Number(e.target.value))}
            className="rounded-lg border border-zinc-200 dark:border-obsidian-700 bg-white dark:bg-obsidian-900 px-2.5 py-1 font-medium text-zinc-800 dark:text-zinc-200"
          >
            <option value={0}>Reyting: Barchasi</option>
            <option value={70}>Reyting: 70+</option>
            <option value={80}>Reyting: 80+ (Adolatli narx)</option>
            <option value={90}>Reyting: 90+</option>
          </select>

          <select
            value={radiusKm}
            onChange={(e) => setRadiusKm(Number(e.target.value))}
            className="rounded-lg border border-zinc-200 dark:border-obsidian-700 bg-white dark:bg-obsidian-900 px-2.5 py-1 font-medium text-zinc-800 dark:text-zinc-200"
          >
            <option value={0.5}>Masofa: 0.5 km</option>
            <option value={1.0}>Masofa: 1 km</option>
            <option value={1.5}>Masofa: 1.5 km</option>
            <option value={2.0}>Masofa: 2 km</option>
            <option value={5.0}>Masofa: 5 km</option>
          </select>

          <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-zinc-200 dark:border-obsidian-700 bg-white dark:bg-obsidian-900 cursor-pointer hover:border-emerald-500/60 transition">
            <input
              type="checkbox"
              checked={discountsOnly}
              onChange={(e) => setDiscountsOnly(e.target.checked)}
              className="accent-emerald-600"
            />
            <Tag className="w-3.5 h-3.5 text-emerald-600" />
            <span className="font-medium text-zinc-800 dark:text-zinc-200">Faqat chegirmali</span>
          </label>

          {(minRating > 0 || radiusKm !== 2.0 || discountsOnly || sortOrder !== 'total_asc') && (
            <button
              type="button"
              onClick={() => {
                setMinRating(0);
                setRadiusKm(2.0);
                setDiscountsOnly(false);
                setSortOrder('total_asc');
              }}
              className="ml-auto text-xs font-semibold text-zinc-500 hover:text-zinc-900 dark:hover:text-white underline"
            >
              Tozalash
            </button>
          )}
        </div>

        <NearbyStoresMap
          origin={location}
          stores={nearbyData?.stores || []}
          selectedStore={selectedStore}
          onSelectStore={handleOpenDirections}
          radiusKm={radiusKm}
        />

        {loading ? (
          <div className="text-sm text-zinc-500 py-8 text-center">Savat narxlari hisoblanmoqda...</div>
        ) : (nearbyData?.stores || []).length === 0 ? (
          <div className="text-sm text-zinc-500 py-8 text-center surface-subtle">
            Tanlangan filtrlar bo'yicha do'kon topilmadi. Masofani kengaytiring yoki filtrlarni yumshating.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {(nearbyData?.stores || []).map((st, idx) => (
              <div
                key={st.store_id}
                className={`rounded-2xl border p-4 transition-all flex flex-col justify-between mizan-card ${
                  st.is_cheapest
                    ? 'bg-emerald-50/40 dark:bg-emerald-950/20 border-emerald-500/70'
                    : 'bg-white dark:bg-obsidian-850 border-zinc-200/80 dark:border-obsidian-700'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] font-mono text-zinc-400">#{idx + 1}</span>
                        <h3 className="font-bold text-zinc-950 dark:text-white text-sm truncate">{st.name}</h3>
                        {st.is_cheapest && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-600 text-white">
                            <Award className="w-3 h-3" /> Eng arzon
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                        <span>{st.distance_km} km</span>
                        <span>·</span>
                        {st.is_honest_price ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                            <ShieldCheck className="w-3.5 h-3.5" /> Adolatli narx {st.honest_rating}
                          </span>
                        ) : (
                          <span className="font-semibold text-rose-600 dark:text-rose-400">
                            Reyting {st.honest_rating} ({st.complaints_30d} shikoyat)
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-zinc-400 truncate mt-0.5">{st.address}</p>
                    </div>

                    <div className="text-right shrink-0 num">
                      <div className="text-[10px] uppercase tracking-wide text-zinc-400 font-semibold">Jami savat</div>
                      <div className="text-lg font-extrabold text-zinc-950 dark:text-white leading-tight">
                        {formatUzs(st.basket_total_uzs)}
                      </div>
                      {st.savings_vs_max_uzs > 0 && (
                        <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold">
                          Tejam: {formatUzs(st.savings_vs_max_uzs)}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Clean Line-Item Breakdown */}
                  <div className="flex flex-wrap gap-1.5">
                    {(st.items || []).map((it) => (
                      <span
                        key={it.product_code}
                        className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-zinc-100/90 dark:bg-obsidian-900 border border-zinc-200/70 dark:border-obsidian-700 text-[11px] text-zinc-700 dark:text-zinc-300 num"
                      >
                        <span>
                          {it.product_name_uz} ×{it.qty}
                        </span>
                        <strong className="text-zinc-950 dark:text-white">{formatUzs(it.line_total_uzs)}</strong>
                        {it.discount_percent > 0 && (
                          <span className="text-emerald-600 dark:text-emerald-400 font-bold">-{it.discount_percent}%</span>
                        )}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="flex items-center gap-2 mt-4 pt-3 border-t border-zinc-100 dark:border-obsidian-700/80">
                  <button
                    type="button"
                    onClick={() => handleOpenDirections(st)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 text-xs font-semibold hover:opacity-90 transition"
                  >
                    <Navigation className="w-3.5 h-3.5" /> Xarita / Yo'nalish
                  </button>
                  <button
                    type="button"
                    onClick={() => onStartComplaint(st)}
                    className="ml-auto inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-zinc-600 dark:text-zinc-300 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition"
                  >
                    <AlertTriangle className="w-3.5 h-3.5" /> Shikoyat
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Regional Price Intelligence (User Region First + Cheapest per Product) */}
      <section className="space-y-4">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {products.map((p) => (
            <button
              key={p.code}
              type="button"
              onClick={() => setMapProduct(p.code)}
              className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
                mapProduct === p.code
                  ? 'bg-zinc-950 dark:bg-emerald-600 text-white border-transparent shadow-sm'
                  : 'bg-white dark:bg-obsidian-900 text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-obsidian-700 hover:border-zinc-300'
              }`}
            >
              <span>{p.name_uz}</span>
            </button>
          ))}
        </div>

        <UzbekistanTileMap
          data={regionalData}
          selectedRegionCode={selectedRegionCode}
          onSelectRegion={setSelectedRegionCode}
        />

        {regionalCheapest?.regions?.[0] && (
          <div className="surface p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                  narx.stat.uz uslubida hududiy minimal narxlar
                </div>
                <h3 className="font-bold text-zinc-950 dark:text-white text-[15px] mt-0.5">
                  {regionalCheapest.regions[0].region_name_uz} — eng arzon manzillar
                </h3>
              </div>
              <select
                value={selectedRegionCode}
                onChange={(e) => setSelectedRegionCode(e.target.value)}
                className="rounded-xl border border-zinc-200 dark:border-obsidian-700 bg-zinc-50 dark:bg-obsidian-850 px-3 py-1.5 text-xs font-semibold"
              >
                {(regionalData?.regions || []).map((rg) => (
                  <option key={rg.code} value={rg.code}>
                    {rg.name_uz}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {regionalCheapest.regions[0].items.map((item) => (
                <div key={item.product_code} className="surface-subtle p-3.5 text-xs space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <ProductIcon code={item.product_code} size="sm" />
                      <span className="font-bold text-zinc-900 dark:text-white truncate">{item.product_name_uz}</span>
                    </div>
                    <span className="text-[10px] text-zinc-400 shrink-0">{item.unit_uz}</span>
                  </div>
                  <div className="flex items-baseline justify-between num">
                    <span className="text-base font-extrabold text-emerald-600 dark:text-emerald-400">
                      {formatUzs(item.min_price_uzs)}
                    </span>
                    <span className="text-[11px] text-zinc-400">O'rt: {formatUzs(item.avg_price_uzs)}</span>
                  </div>
                  <div>
                    <div className="font-semibold text-zinc-800 dark:text-zinc-200 truncate">
                      {item.cheapest_store_name}
                    </div>
                    <div className="text-[11px] text-zinc-400 truncate">{item.cheapest_address}</div>
                  </div>
                  <div className="flex items-center gap-3 pt-2 border-t border-zinc-200/70 dark:border-obsidian-700">
                    <a
                      href={item.yandex_maps_url}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 hover:text-amber-600 inline-flex items-center gap-1"
                    >
                      Yandex <ExternalLink className="w-3 h-3" />
                    </a>
                    <a
                      href={item.google_maps_url}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 hover:text-emerald-600 inline-flex items-center gap-1"
                    >
                      Google <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Centered Yandex / Google Maps Modal (via Portal) */}
      {mapModalStore &&
        createPortal(
          <div
            onClick={() => setMapModalStore(null)}
            className="fixed inset-0 z-[9999] bg-black/55 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white dark:bg-obsidian-900 rounded-2xl max-w-md w-full p-6 shadow-2xl border border-zinc-200 dark:border-obsidian-700 space-y-5 animate-scale-in"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                    Yo'nalishni tanlang
                  </div>
                  <h4 className="text-lg font-extrabold text-zinc-950 dark:text-white mt-0.5">{mapModalStore.name}</h4>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 num">
                    {mapModalStore.address} · {mapModalStore.distance_km} km ·{' '}
                    <strong className="text-zinc-800 dark:text-zinc-200">{formatUzs(mapModalStore.basket_total_uzs)}</strong>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setMapModalStore(null)}
                  className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-obsidian-800"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <a
                  href={mapModalStore.yandex_maps_url}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-zinc-950 font-bold text-sm transition"
                >
                  Yandex Maps <ExternalLink className="w-4 h-4" />
                </a>
                <a
                  href={mapModalStore.google_maps_url}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-zinc-950 dark:bg-emerald-600 hover:opacity-90 text-white font-bold text-sm transition"
                >
                  Google Maps <ExternalLink className="w-4 h-4" />
                </a>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
