import React, { useEffect, useState } from 'react';
import {
  Store,
  Inbox,
  Clock,
  TrendingUp,
  CheckCircle2,
  FastForward,
  ShieldAlert,
  ShieldCheck,
  Tag,
  Camera,
  Eye,
  ShoppingBag,
  MessageSquare,
  Sliders,
  Volume2,
  Sparkles,
} from 'lucide-react';
import { api } from '../../api/client';
import StorePricingPanel from './StorePricingPanel';
import ProductIcon from '../../components/ProductIcon';
import {
  COMPLAINT_TYPE_LABELS,
  STATUS_LABELS,
  ESCALATION_REASON_LABELS,
  formatUzs,
  formatCountdownDays,
} from '../../constants/uzbekistan';

export default function StoreOwnerShell() {
  const storeId = 1; // Demo store: "Namuna Market" MChJ
  const [tab, setTab] = useState('pricing');
  const [dashboard, setDashboard] = useState(null);
  const [pricingData, setPricingData] = useState(null);
  const [complaints, setComplaints] = useState([]);
  const [expiryItems, setExpiryItems] = useState([]);
  const [demand, setDemand] = useState(null);
  const [toast, setToast] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [resolvePhotos, setResolvePhotos] = useState({});
  const [chatDrafts, setChatDrafts] = useState({});
  const [discountMap, setDiscountMap] = useState({});

  const loadAll = () => {
    Promise.all([
      api.getStoreDashboard(storeId),
      api.getStorePricing(storeId),
      api.getStoreComplaints(storeId),
      api.getStoreExpiryItems(storeId),
      api.getStoreDemandInsights(storeId),
    ])
      .then(([dash, prc, comp, exp, dem]) => {
        setDashboard(dash);
        setPricingData(prc);
        setComplaints(comp);
        setExpiryItems(exp);
        setDemand(dem);
      })
      .catch(console.error);
  };

  useEffect(() => {
    loadAll();
  }, []);

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 5500);
  };

  const handleSendChat = async (complaintId) => {
    const text = (chatDrafts[complaintId] || '').trim();
    if (!text) return;
    setBusyId(complaintId);
    try {
      await api.sendStoreChat(storeId, complaintId, text);
      setChatDrafts((prev) => ({ ...prev, [complaintId]: '' }));
      showToast("Anonim iste'molchiga javob yuborildi.");
      loadAll();
    } catch (e) {
      showToast(e.message);
    } finally {
      setBusyId(null);
    }
  };

  const handleResolve = async (complaintId) => {
    setBusyId(complaintId);
    try {
      const fd = new FormData();
      fd.append('note', "Rasta narxi yangilandi, xaridorga chegirma/qaytarim taklif qilindi.");
      if (resolvePhotos[complaintId]) {
        fd.append('photo', resolvePhotos[complaintId]);
      }
      const res = await api.resolveStoreComplaint(storeId, complaintId, fd);
      showToast(res.message_uz);
      loadAll();
    } catch (e) {
      showToast(e.message);
    } finally {
      setBusyId(null);
    }
  };

  const handleSimulate3d = async (complaintId) => {
    setBusyId(complaintId);
    try {
      const res = await api.simulate3dPassed(storeId, complaintId);
      showToast(res.message_uz);
      loadAll();
    } catch (e) {
      showToast(e.message);
    } finally {
      setBusyId(null);
    }
  };

  const handlePutDiscount = async (itemId) => {
    setBusyId(itemId);
    try {
      const pct = Number(discountMap[itemId] || 40);
      const res = await api.putExpiryItemOnDiscount(storeId, itemId, pct);
      showToast(res.message_uz);
      loadAll();
    } catch (e) {
      showToast(e.message);
    } finally {
      setBusyId(null);
    }
  };

  const handleSimulateCleanDays = async (days = 7) => {
    setBusyId(`clean-${days}`);
    try {
      const res = await api.simulateStoreCleanDays(storeId, days);
      showToast(res.message_uz);
      loadAll();
    } catch (e) {
      showToast(e.message);
    } finally {
      setBusyId(null);
    }
  };

  if (!dashboard) return <div className="p-6 text-sm text-slate-500">Do'kon paneli yuklanmoqda...</div>;

  const { store, kpis, rating_recovery: rec } = dashboard;

  return (
    <div className="space-y-5">
      {/* Store Identity Header */}
      <div className="bg-slate-900 text-white rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4 shadow-md">
        <div>
          <div className="text-xs text-emerald-300 font-semibold uppercase tracking-wider flex items-center gap-1.5">
            <Store className="w-4 h-4" /> Do'kon egasi kabineti
          </div>
          <h2 className="text-xl font-extrabold mt-0.5">{store.llc_name}</h2>
          <p className="text-xs text-slate-300 mt-0.5">
            STIR: <span className="font-mono">{store.tax_id}</span> • {store.address}
          </p>
          <p className="text-[11px] text-slate-400 mt-1">{kpis.rating_formula_uz}</p>
        </div>
        <div
          className={`px-4 py-2.5 rounded-xl border text-center ${
            store.is_honest_price
              ? 'bg-emerald-800/70 border-emerald-500'
              : 'bg-amber-900/50 border-amber-500'
          }`}
        >
          <div className="text-[11px] opacity-80">Shikoyatlar bo'yicha reyting</div>
          <div className="text-2xl font-extrabold">{kpis.honest_rating} / 100</div>
          <div className="text-[11px] font-semibold">
            {store.is_honest_price
              ? 'Adolatli narx belgisi faol'
              : `Faol shikoyatlar: ${kpis.complaints_30d} ta (80+ uchun kamaytiring)`}
          </div>
        </div>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="text-xs text-slate-500 flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-600" /> Do'kon reytingi
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-1">{kpis.honest_rating}/100</div>
          <div className="text-[11px] text-slate-400">Shikoyatlar soniga bog'liq</div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="text-xs text-slate-500 flex items-center gap-1.5">
            <Eye className="w-4 h-4 text-blue-600" /> Ilovadagi ko'rishlar
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-1">{kpis.app_views.toLocaleString('ru-RU')}</div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="text-xs text-slate-500 flex items-center gap-1.5">
            <ShoppingBag className="w-4 h-4 text-indigo-600" /> Ilova orqali xaridlar
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-1">{kpis.app_purchases}</div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="text-xs text-slate-500 flex items-center gap-1.5">
            <ShieldAlert className="w-4 h-4 text-rose-600" /> Ochiq murojaatlar (30k: {kpis.complaints_30d})
          </div>
          <div className="text-2xl font-extrabold text-rose-600 mt-1">{kpis.open_complaints}</div>
        </div>
      </div>

      {/* Rating Restoration Progress Card (30-Day Decay + 7-Day Clean Streak) */}
      {rec && (
        <div className="surface p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                Reytingni tiklash jarayoni (30 kunlik so'nish + 7 kunlik bonus)
              </div>
              <div className="text-sm font-bold text-zinc-950 dark:text-white mt-0.5 num">
                Shikoyatsiz seriya: <strong>{rec.clean_days_streak} kun</strong> · Joriy bonus:{' '}
                <strong className="text-emerald-600 dark:text-emerald-400">+{rec.streak_bonus} ball</strong> · So'nuvchi jarima:{' '}
                <strong className="text-rose-600">-{rec.decayed_penalty}</strong>
              </div>
            </div>

            <button
              type="button"
              disabled={busyId === 'clean-7'}
              onClick={() => handleSimulateCleanDays(7)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {busyId === 'clean-7' ? 'Hisoblanmoqda...' : 'Demo: +7 shikoyatsiz kun'}
            </button>
          </div>

          <div className="space-y-1.5">
            <div className="h-2.5 w-full rounded-full bg-zinc-100 dark:bg-obsidian-800 overflow-hidden">
              <div
                style={{ width: `${rec.progress_pct}%` }}
                className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 transition-all duration-500"
              />
            </div>
            <div className="flex flex-wrap justify-between text-[11px] text-zinc-500 num">
              <span>
                {rec.days_to_next_bonus > 0
                  ? `Keyingi +${rec.next_bonus_gain} ball bonusga (${rec.next_milestone_days}-kun): ${rec.days_to_next_bonus} kun qoldi`
                  : "Maksimal 30 kunlik toza seriya bonusi (+10 ball) faol!"}
              </span>
              <span>
                {store.is_honest_price
                  ? "Adolatli narx (80+) faol"
                  : `Adolatli narx (80+) gacha: ${80 - kpis.honest_rating} ball`}
              </span>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-950 text-sm font-medium flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" /> {toast}
        </div>
      )}

      {/* Sub-tabs */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {[
          { id: 'pricing', label: "Narxlar, Simulyator & Raqobatchilar", icon: Sliders },
          { id: 'inbox', label: `Do'konim shikoyatlari & 3k chat (${complaints.length})`, icon: Inbox },
          { id: 'expiry', label: `Yaroqlilik yordamchisi (${expiryItems.length})`, icon: Clock },
          { id: 'demand', label: "Talab tahlili", icon: TrendingUp },
        ].map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`shrink-0 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold transition ${
                active
                  ? 'bg-slate-900 dark:bg-emerald-600 text-white shadow-sm'
                  : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
              }`}
            >
              <Icon className="w-4 h-4" /> {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 0: Price Table + Elasticity -6 Simulator + Nearby Competitor Prices */}
      {tab === 'pricing' && (
        <StorePricingPanel
          storeId={storeId}
          pricingData={pricingData}
          onRefresh={loadAll}
          onToast={showToast}
        />
      )}

      {/* TAB 1: Private 3-Day Complaint Inbox + Anonymous Chat */}
      {tab === 'inbox' && (
        <div className="space-y-3">
          <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-900">
            <strong>3 kunlik maxfiy kelishuv:</strong> Shikoyatlar 3 kun davomida davlat organlariga yuborilmaydi.
            Anonim chatda iste'molchi bilan kelishib, u shikoyatini bekor qilsa — <strong>hech qanday chora ko'rilmaydi</strong> va reytingingiz tushmaydi.
            3 kunda kelishilmasa, murojaat <strong>Biznes-ombudsman / Raqobat qo'mitasiga</strong> o'tadi.
          </div>

          {complaints.map((c) => {
            const st = STATUS_LABELS[c.status] || { text: c.status, cls: 'bg-slate-100 text-slate-700' };
            const canChat = c.status === 'open_store' || c.status === 'resolved_by_store';
            return (
              <div key={c.id} className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-slate-900 text-sm">
                        Murojaat #{c.id} — {COMPLAINT_TYPE_LABELS[c.complaint_type] || c.complaint_type}
                      </span>
                      <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${st.cls}`}>{st.text}</span>
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-100 text-rose-800">
                        AI xavf bali: {c.ai_risk_score}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {c.complainant_label} • Mahsulot: <strong>{c.product_name_uz}</strong>
                      {c.receipt_code && (
                        <span>
                          {' '}• Chek dalili: <strong className="font-mono text-slate-700">{c.receipt_code}</strong>
                        </span>
                      )}
                    </div>
                  </div>
                  {canChat && (
                    <div className="px-3 py-1 rounded-lg bg-amber-100 text-amber-900 text-xs font-bold flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" /> {formatCountdownDays(c.remaining_seconds)}
                    </div>
                  )}
                </div>

                <div className="text-sm text-slate-700">{c.description_text}</div>

                {/* Direct Audio Message from Consumer (Playable) */}
                {c.voice_audio_url && (
                  <div className="surface-subtle p-3 space-y-1.5">
                    <div className="text-[11px] font-semibold text-zinc-600 dark:text-zinc-300 flex items-center gap-1.5">
                      <Volume2 className="w-3.5 h-3.5 text-emerald-600" /> Anonim iste'molchining ovozli xabari
                    </div>
                    <audio controls src={c.voice_audio_url} className="h-8 w-full max-w-md" />
                  </div>
                )}

                {/* AI Findings */}
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs space-y-1">
                  <div className="font-semibold text-slate-800">AI tahlili:</div>
                  <ul className="list-disc pl-4 text-slate-700 space-y-0.5">
                    {(c.ai_findings || []).map((f, idx) => (
                      <li key={idx}>{f}</li>
                    ))}
                  </ul>
                  {c.is_escalated && (
                    <div className="text-rose-700 font-semibold pt-1">
                      Eskalatsiya sabablari:{' '}
                      {(c.escalation_reasons || []).map((r) => ESCALATION_REASON_LABELS[r] || r).join('; ')}
                    </div>
                  )}
                </div>

                {/* Evidence Photos */}
                {c.photo_urls?.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {c.photo_urls.map((url, idx) => (
                      <img key={idx} src={url} alt="Dalil" className="h-24 rounded-lg border border-slate-200 object-cover" />
                    ))}
                  </div>
                )}

                {/* Anonymous Mediation Chat (Store Owner sees ONLY 'Anonim iste'molchi') */}
                {(c.messages?.length > 0 || canChat) && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 space-y-2">
                    <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                      <MessageSquare className="w-3.5 h-3.5 text-indigo-600" /> Anonim kelishuv chati (iste'molchi shaxsi yashirilgan)
                    </div>
                    <div className="space-y-1.5 max-h-44 overflow-y-auto">
                      {(c.messages || []).map((m) => (
                        <div
                          key={m.id}
                          className={`p-2 rounded-xl text-xs max-w-[85%] ${
                            m.sender_role === 'store'
                              ? 'ml-auto bg-indigo-600 text-white'
                              : 'mr-auto bg-white text-slate-800 border border-slate-200'
                          }`}
                        >
                          <div className="text-[10px] font-bold opacity-80">{m.sender_label}</div>
                          <div>{m.message_uz}</div>
                        </div>
                      ))}
                    </div>
                    {canChat && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        <input
                          type="text"
                          value={chatDrafts[c.id] || ''}
                          onChange={(e) => setChatDrafts((prev) => ({ ...prev, [c.id]: e.target.value }))}
                          placeholder="Anonim iste'molchiga yechim taklif yozing (masalan: farqni qaytaramiz)..."
                          className="flex-1 min-w-[200px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                        />
                        <button
                          type="button"
                          disabled={busyId === c.id}
                          onClick={() => handleSendChat(c.id)}
                          className="px-3.5 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 disabled:opacity-50"
                        >
                          Javob yuborish
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {c.status === 'open_store' && (
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 cursor-pointer hover:bg-slate-50">
                      <Camera className="w-3.5 h-3.5" />
                      {resolvePhotos[c.id] ? resolvePhotos[c.id].name : 'Tuzatilgan rasm (ixtiyoriy)'}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) =>
                          setResolvePhotos((prev) => ({ ...prev, [c.id]: e.target.files?.[0] || null }))
                        }
                      />
                    </label>
                    <button
                      type="button"
                      disabled={busyId === c.id}
                      onClick={() => handleResolve(c.id)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Hal qilindi (rasm biriktirish)
                    </button>
                    <button
                      type="button"
                      disabled={busyId === c.id}
                      onClick={() => handleSimulate3d(c.id)}
                      className="ml-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-50 border border-rose-300 text-rose-800 text-xs font-semibold hover:bg-rose-100 disabled:opacity-50"
                    >
                      <FastForward className="w-3.5 h-3.5" /> Demo: 3 kun o'tdi (kelishilmadi → Ombudsman)
                    </button>
                  </div>
                )}

                {c.store_resolution_note && (
                  <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-900 dark:text-emerald-200 flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" /> {c.store_resolution_note}
                    </span>
                    {c.store_resolution_photo_url && (
                      <img src={c.store_resolution_photo_url} alt="Tuzatilgan" className="h-12 rounded border border-emerald-300" />
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* TAB 2: Expiry Assistant */}
      {tab === 'expiry' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm space-y-4">
          <div>
            <h3 className="font-bold text-slate-900 text-base">Yaroqlilik muddati 3 kun ichida tugaydigan tovarlar</h3>
            <p className="text-xs text-slate-500">
              Qonunbuzarlikka yo'l qo'ymaslik va isrofni kamaytirish uchun tovarni chegirmaga qo'ying — u darhol iste'molchilarning "Muddati yaqin" bo'limida ko'rinadi.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {expiryItems.map((it) => (
              <div key={it.id} className="rounded-xl border border-amber-200 bg-amber-50/40 p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <ProductIcon code={it.product_code} size="sm" />
                    <div>
                      <div className="font-bold text-slate-900 text-sm">{it.item_label_uz}</div>
                      <div className="text-xs text-slate-600 mt-0.5 num">
                        Soliq narxi: {formatUzs(it.regular_price_uzs)} · Muddat: <strong>{it.expires_at}</strong> ({it.days_left} kun)
                      </div>
                    </div>
                  </div>
                  {it.is_listed_on_feed && (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-bold">
                      -{it.discount_percent}% faol
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={discountMap[it.id] || it.discount_percent || 40}
                    onChange={(e) => setDiscountMap((prev) => ({ ...prev, [it.id]: Number(e.target.value) }))}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold"
                  >
                    <option value={30}>-30% chegirma</option>
                    <option value={40}>-40% chegirma</option>
                    <option value={50}>-50% chegirma</option>
                  </select>
                  <button
                    type="button"
                    disabled={busyId === it.id}
                    onClick={() => handlePutDiscount(it.id)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-bold hover:bg-amber-700 disabled:opacity-50"
                  >
                    <Tag className="w-3.5 h-3.5" /> Chegirmaga qo'yish
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: Demand Insights */}
      {tab === 'demand' && demand && (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm space-y-4">
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-950 flex items-start gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <span>{demand.anti_collusion_notice_uz}</span>
          </div>

          <h3 className="font-bold text-slate-900 text-base">
            {demand.district} tumanida xaridorlar talabi va zaxira signallari (so'nggi 7 kun)
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {demand.signals.map((sig) => (
              <div key={sig.product_code} className="rounded-xl border border-slate-200 p-3.5 flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <ProductIcon code={sig.product_code} size="sm" />
                  <div>
                    <div className="font-bold text-slate-900 text-sm">{sig.product_name_uz}</div>
                    <p className="text-xs text-slate-600 mt-0.5">{sig.stock_signal_uz}</p>
                    <div className="text-[11px] text-slate-400 mt-1 num">
                      Hududiy qidiruvlar: {sig.search_queries_7d} marta
                    </div>
                  </div>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-lg text-xs font-extrabold shrink-0 ${
                    sig.demand_change_pct_7d >= 10
                      ? 'bg-rose-100 text-rose-800'
                      : sig.demand_change_pct_7d >= 5
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {sig.demand_change_pct_7d > 0 ? '+' : ''}
                  {sig.demand_change_pct_7d}%
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
