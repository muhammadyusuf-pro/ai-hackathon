import React, { useEffect, useState, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  MapPin,
  Navigation,
  ShieldCheck,
  AlertTriangle,
  ExternalLink,
  LocateFixed,
  ShoppingCart,
  Plus,
  Minus,
  X,
  ArrowUpNarrowWide,
  SlidersHorizontal,
  Tag,
} from 'lucide-react';
import { api } from '../../api/client';
import { formatUzs } from '../../constants/uzbekistan';
import UzbekistanTileMap from '../../components/UzbekistanTileMap';
import NearbyStoresMap from '../../components/NearbyStoresMap';

export default function ConsumerHome({ location, onRequestGeo, onStartComplaint }) {
  const [products, setProducts] = useState([]);
  // Multi-product shopping basket: { productCode: qty }
  const [basket, setBasket] = useState({ milk: 1, bread: 2, eggs: 1 });
  const [mapProduct, setMapProduct] = useState('milk');
  // Filters & default ascending sort (least total basket price first)
  const [sortOrder, setSortOrder] = useState('total_asc'); // total_asc (default) | distance_asc | rating_desc | discount_desc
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
        // Keep at least 1 product in basket
        if (Object.keys(next).length > 1) {
          delete next[code];
        }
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
    <div className="space-y-5">
      {/* Location Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-3.5 flex flex-wrap items-center justify-between gap-2 shadow-sm">
        <div className="flex items-center gap-2 text-sm">
          <MapPin className="w-4 h-4 text-emerald-600 shrink-0" />
          <span className="font-medium text-slate-800">{location.label}</span>
          <span className="text-xs text-slate-400 font-mono">
            ({location.lat.toFixed(4)}, {location.lon.toFixed(4)})
          </span>
        </div>
        <button
          type="button"
          onClick={onRequestGeo}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 px-3 py-1.5 rounded-lg"
        >
          <LocateFixed className="w-3.5 h-3.5" /> Geolokatsiyani yangilash
        </button>
      </div>

      {/* Multi-Product Shopping Basket Builder */}
      <div className="bg-white rounded-2xl border border-emerald-200 p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-bold text-slate-900 text-base flex items-center gap-2">
              <ShoppingCart className="w-5 h-5 text-emerald-600" /> Xarid savatini tanlang ({totalItemsCount} ta mahsulot)
            </h3>
            <p className="text-xs text-slate-500">
              Sotib olmoqchi bo'lgan barcha mahsulotlarni belgilang — tizim yaqin do'konlardagi <strong>umumiy savat summasini</strong> hisoblab solishtiradi.
            </p>
          </div>
          {nearbyData && (
            <div className="text-xs bg-emerald-50 border border-emerald-200 text-emerald-900 px-3 py-1.5 rounded-xl font-medium">
              Eng arzon savat: <strong>{formatUzs(nearbyData.min_basket_uzs)}</strong> • Eng qimmati: <strong>{formatUzs(nearbyData.max_basket_uzs)}</strong>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {products.map((p) => {
            const qty = basket[p.code] || 0;
            const selected = qty > 0;
            return (
              <div
                key={p.code}
                className={`rounded-xl border p-2.5 transition flex flex-col justify-between gap-2 ${
                  selected
                    ? 'bg-emerald-50 border-emerald-500 ring-1 ring-emerald-300'
                    : 'bg-slate-50/70 border-slate-200 hover:border-emerald-300'
                }`}
              >
                <button
                  type="button"
                  onClick={() => toggleProduct(p.code)}
                  className="text-left flex items-center justify-between gap-1"
                >
                  <span className="text-sm font-bold text-slate-900 truncate">
                    {p.icon} {p.name_uz}
                  </span>
                  <span className="text-[10px] text-slate-500 shrink-0">{p.unit_uz}</span>
                </button>

                {selected ? (
                  <div className="flex items-center justify-between gap-1 pt-1 border-t border-emerald-200">
                    <button
                      type="button"
                      onClick={() => changeQty(p.code, -1)}
                      className="w-6 h-6 rounded-md bg-white border border-emerald-300 flex items-center justify-center text-emerald-800 hover:bg-emerald-100"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <span className="text-xs font-extrabold text-emerald-950">{qty} dona</span>
                    <button
                      type="button"
                      onClick={() => changeQty(p.code, 1)}
                      className="w-6 h-6 rounded-md bg-emerald-600 text-white flex items-center justify-center hover:bg-emerald-700"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => toggleProduct(p.code)}
                    className="text-[11px] font-semibold text-emerald-700 hover:underline text-left"
                  >
                    + Savatga qo'shish
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Nearby Stores Basket Sum Comparison + Filters + Map */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-bold text-slate-900 text-base">
              Yaqin do'konlarda umumiy savat narxi ({nearbyData?.count ?? 0} ta do'kon, {radiusKm} km)
            </h3>
            <p className="text-xs text-slate-500">
              Standart tartib: <strong>eng arzon umumiy savatdan boshlab (o'sish tartibida)</strong> • Reyting shikoyatlar soniga qarab hisoblanadi
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs">
            <ArrowUpNarrowWide className="w-3.5 h-3.5 text-slate-500 ml-1.5" />
            {[
              { id: 'total_asc', label: 'Eng arzon savat ↑' },
              { id: 'distance_asc', label: 'Masofa ↑' },
              { id: 'rating_desc', label: 'Reyting ↓' },
              { id: 'discount_desc', label: 'Chegirma ↓' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSortOrder(opt.id)}
                className={`px-2.5 py-1 rounded-lg font-semibold transition ${
                  sortOrder === opt.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Retailer Filters Bar: Rating, Distance, Discounts */}
        <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 flex flex-wrap items-center gap-3 text-xs">
          <div className="inline-flex items-center gap-1.5 font-bold text-slate-700">
            <SlidersHorizontal className="w-4 h-4 text-emerald-600" /> Filtrlar:
          </div>

          {/* Rating Filter */}
          <div className="flex items-center gap-1.5">
            <label className="text-slate-600 font-medium">Reyting:</label>
            <select
              value={minRating}
              onChange={(e) => setMinRating(Number(e.target.value))}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-semibold text-slate-800"
            >
              <option value={0}>Barchasi</option>
              <option value={70}>70+ reyting</option>
              <option value={80}>80+ (Halol narx)</option>
              <option value={90}>90+ (Eng ishonchli)</option>
            </select>
          </div>

          {/* Distance Filter */}
          <div className="flex items-center gap-1.5">
            <label className="text-slate-600 font-medium">Masofa:</label>
            <select
              value={radiusKm}
              onChange={(e) => setRadiusKm(Number(e.target.value))}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-semibold text-slate-800"
            >
              <option value={0.5}>0.5 km gacha</option>
              <option value={1.0}>1 km gacha</option>
              <option value={1.5}>1.5 km gacha</option>
              <option value={2.0}>2 km gacha</option>
              <option value={5.0}>5 km gacha</option>
            </select>
          </div>

          {/* Discounts Only Filter */}
          <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-300 bg-white cursor-pointer hover:border-emerald-400">
            <input
              type="checkbox"
              checked={discountsOnly}
              onChange={(e) => setDiscountsOnly(e.target.checked)}
            />
            <Tag className="w-3.5 h-3.5 text-rose-600" />
            <span className="font-semibold text-slate-800">Faqat chegirmali do'konlar</span>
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
              className="ml-auto text-xs font-semibold text-rose-700 hover:underline"
            >
              Filtrlarni tozalash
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
          <div className="text-sm text-slate-500 py-6 text-center">Savat narxlari hisoblanmoqda...</div>
        ) : (nearbyData?.stores || []).length === 0 ? (
          <div className="text-sm text-slate-500 py-8 text-center bg-slate-50 rounded-xl border border-slate-200">
            Tanlangan filtrlar bo'yicha do'kon topilmadi. Masofani kengaytiring yoki filtrlarni yumshating.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {(nearbyData?.stores || []).map((st, idx) => {
              const isSelected = selectedStore?.store_id === st.store_id;
              return (
                <div
                  key={st.store_id}
                  className={`rounded-xl border p-3.5 transition flex flex-col justify-between ${
                    st.is_cheapest
                      ? 'border-emerald-500 bg-emerald-50/40 ring-1 ring-emerald-200'
                      : isSelected
                      ? 'border-blue-500 bg-blue-50/40 ring-2 ring-blue-200'
                      : 'border-slate-200 hover:border-emerald-300 bg-white'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] font-mono text-slate-400">#{idx + 1}</span>
                          <h4 className="font-bold text-slate-900 text-sm">{st.name}</h4>
                          {st.is_cheapest && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-600 text-white">
                              🏆 Eng arzon savat
                            </span>
                          )}
                          {st.is_honest_price ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-100 text-emerald-800">
                              <ShieldCheck className="w-3 h-3" /> Halol narx ({st.honest_rating})
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-100 text-rose-800">
                              Reyting: {st.honest_rating}/100 ({st.complaints_30d} shikoyat)
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {st.address} • <strong className="text-slate-700">{st.distance_km} km</strong> • Shikoyatlar: <strong>{st.complaints_30d}</strong>
                        </p>
                      </div>

                      <div className="text-right shrink-0">
                        <div className="text-[10px] uppercase text-slate-400 font-semibold">Jami savat</div>
                        <div className="text-base font-extrabold text-slate-900">
                          {formatUzs(st.basket_total_uzs)}
                        </div>
                        {st.basket_discount_uzs > 0 && (
                          <div className="text-[10px] text-rose-600 font-bold">
                            Chegirma: -{formatUzs(st.basket_discount_uzs)}
                          </div>
                        )}
                        {st.savings_vs_max_uzs > 0 && (
                          <div className="text-[10px] text-emerald-700 font-semibold">
                            Tejamkorlik: {formatUzs(st.savings_vs_max_uzs)}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Per-item basket breakdown */}
                    <div className="flex flex-wrap gap-1.5 mt-2.5">
                      {(st.items || []).map((it) => (
                        <span
                          key={it.product_code}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700 text-[11px]"
                        >
                          <span>{it.icon}</span>
                          <span>{it.product_name_uz} ×{it.qty}:</span>
                          <strong>{formatUzs(it.line_total_uzs)}</strong>
                          {it.discount_percent > 0 && (
                            <span className="text-rose-600 font-bold">(-{it.discount_percent}%)</span>
                          )}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 mt-3 pt-2.5 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => handleOpenDirections(st)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
                    >
                      <Navigation className="w-3.5 h-3.5" /> Xarita / Yo'nalish
                    </button>
                    <button
                      type="button"
                      onClick={() => onStartComplaint(st)}
                      className="ml-auto inline-flex items-center gap-1 text-xs font-medium text-rose-700 hover:bg-rose-50 px-2.5 py-1.5 rounded-lg border border-rose-200"
                    >
                      <AlertTriangle className="w-3.5 h-3.5" /> Soxta chegirma / Shikoyat
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 14-Region Schematic Tile Map + Cheapest Product Locations per Region (narx.stat.uz style) */}
      <div className="space-y-3">
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <span className="text-xs font-semibold text-slate-500 shrink-0">Hududiy xarita mahsuloti:</span>
          {products.map((p) => (
            <button
              key={p.code}
              type="button"
              onClick={() => setMapProduct(p.code)}
              className={`shrink-0 px-2.5 py-1 rounded-lg text-xs font-medium border ${
                mapProduct === p.code
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-white text-slate-700 border-slate-200'
              }`}
            >
              {p.icon} {p.name_uz}
            </button>
          ))}
        </div>

        <UzbekistanTileMap
          data={regionalData}
          selectedRegionCode={selectedRegionCode}
          onSelectRegion={setSelectedRegionCode}
        />

        {/* Cheapest of each product in the selected region with map coordinates */}
        {regionalCheapest?.regions?.[0] && (
          <div className="bg-white rounded-2xl border border-emerald-200 dark:border-emerald-900 p-4 shadow-sm space-y-3 animate-fade-slide">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-bold text-slate-900 text-sm flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-emerald-600" />
                  {regionalCheapest.regions[0].region_name_uz} — har bir mahsulot bo'yicha eng arzon manzillar (narx.stat.uz uslubi)
                </h3>
                <p className="text-xs text-slate-500">
                  Yuqoridagi xaritadan istalgan viloyatni bosing — eng arzon nuqta va xarita yo'nalishi chiqadi.
                </p>
              </div>
              <select
                value={selectedRegionCode}
                onChange={(e) => setSelectedRegionCode(e.target.value)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold"
              >
                {(regionalData?.regions || []).map((rg) => (
                  <option key={rg.code} value={rg.code}>
                    {rg.name_uz}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {regionalCheapest.regions[0].items.map((item) => (
                <div key={item.product_code} className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-900">
                      {item.icon} {item.product_name_uz}
                    </span>
                    <span className="text-[10px] text-slate-500">{item.unit_uz}</span>
                  </div>
                  <div className="flex items-baseline justify-between">
                    <span className="text-sm font-extrabold text-emerald-600">{formatUzs(item.min_price_uzs)}</span>
                    <span className="text-[10px] text-slate-400">O'rt: {formatUzs(item.avg_price_uzs)}</span>
                  </div>
                  <div className="text-[11px] font-semibold text-slate-700 truncate">{item.cheapest_store_name}</div>
                  <div className="text-[10px] text-slate-500 truncate">{item.cheapest_address}</div>
                  <div className="flex items-center gap-3 pt-1 border-t border-slate-200">
                    <a
                      href={item.yandex_maps_url}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[11px] font-bold text-amber-600 hover:underline inline-flex items-center gap-0.5"
                    >
                      Yandex <ExternalLink className="w-3 h-3" />
                    </a>
                    <a
                      href={item.google_maps_url}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[11px] font-bold text-blue-600 hover:underline inline-flex items-center gap-0.5"
                    >
                      Google <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Choose Yandex Maps or Google Maps Modal — rendered via Portal at true viewport center */}
      {mapModalStore &&
        createPortal(
          <div
            onClick={() => setMapModalStore(null)}
            className="fixed inset-0 z-[9999] bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-5 shadow-2xl border border-slate-200 dark:border-slate-700 space-y-4 animate-scale-in"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 uppercase">
                    Yo'nalishni tanlang
                  </div>
                  <h4 className="text-lg font-extrabold text-slate-900 dark:text-white">{mapModalStore.name}</h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {mapModalStore.address} • {mapModalStore.distance_km} km • Savat:{' '}
                    <strong>{formatUzs(mapModalStore.basket_total_uzs)}</strong>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setMapModalStore(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <a
                  href={mapModalStore.yandex_maps_url}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-sm shadow-sm"
                >
                  Yandex Maps <ExternalLink className="w-4 h-4" />
                </a>
                <a
                  href={mapModalStore.google_maps_url}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm shadow-sm"
                >
                  Google Maps <ExternalLink className="w-4 h-4" />
                </a>
              </div>

              <div className="text-[11px] text-slate-500 dark:text-slate-400 text-center">
                Yo'nalish xaritada ham chizildi ({mapModalStore.lat.toFixed(4)}, {mapModalStore.lon.toFixed(4)}).
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
