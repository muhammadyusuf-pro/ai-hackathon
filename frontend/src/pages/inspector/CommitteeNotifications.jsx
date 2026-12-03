import React, { useEffect, useState } from 'react';
import {
  BellRing,
  CheckCheck,
  CheckCircle2,
  Network,
  AlertOctagon,
  PackageX,
  TrendingUp,
  ArrowRight,
  RefreshCw,
} from 'lucide-react';
import { api } from '../../api/client';

const CATEGORY_META = {
  cartel: {
    label: 'Kartel',
    icon: Network,
    pill: 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800',
  },
  anomaly: {
    label: 'Anomaliya',
    icon: AlertOctagon,
    pill: 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800',
  },
  stock_alert: {
    label: "Zaxira o'zgarishi",
    icon: PackageX,
    pill: 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800',
  },
  ml_forecast: {
    label: 'SIAT ML Prognoz',
    icon: TrendingUp,
    pill: 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
  },
};

const SEVERITY_BADGE = {
  critical: 'bg-rose-600 text-white',
  high: 'bg-amber-500 text-white',
  medium: 'bg-zinc-700 dark:bg-zinc-600 text-white',
};

const SEVERITY_LABEL = {
  critical: 'KRITIK',
  high: 'YUQORI',
  medium: "O'RTA",
};

export default function CommitteeNotifications({ onUnreadChange, onJumpToTab }) {
  const [data, setData] = useState(null);
  const [category, setCategory] = useState('all');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);

  const load = (cat = category, uOnly = unreadOnly) => {
    setLoading(true);
    api
      .getCommitteeNotifications(cat, uOnly)
      .then((res) => {
        setData(res);
        if (onUnreadChange) {
          onUnreadChange(res.unread_count || 0, res.critical_unread_count || 0);
        }
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load(category, unreadOnly);
  }, [category, unreadOnly]);

  const handleMarkRead = async (id) => {
    setBusyId(id);
    try {
      await api.markCommitteeNotificationRead(id);
      load(category, unreadOnly);
    } catch (e) {
      console.error(e);
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkAll = async () => {
    setBusyId('all');
    try {
      await api.markAllCommitteeNotificationsRead();
      load(category, unreadOnly);
    } catch (e) {
      console.error(e);
    } finally {
      setBusyId(null);
    }
  };

  const counts = data?.counts_by_category || {};
  const list = data?.notifications || [];

  return (
    <div className="space-y-5 animate-fade-slide">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-wider text-rose-600 dark:text-rose-400">
            Real vaqt · Erta ogohlantirish markazi
          </div>
          <h2 className="text-xl font-extrabold tracking-tight text-zinc-950 dark:text-white flex items-center gap-2 mt-0.5">
            <BellRing className="w-5 h-5 text-rose-600" /> Qo'mita Bildirishnomalari
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            Kartel signallari, hududiy anomaliyalar, jonli zaxira uzilishlari va rasmiy SIAT ML prognoz ogohlantirishlari.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => load(category, unreadOnly)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-zinc-200 dark:border-obsidian-700 bg-white dark:bg-obsidian-850 text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-obsidian-800"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Yangilash
          </button>
          <button
            type="button"
            disabled={busyId === 'all' || !data?.unread_count}
            onClick={handleMarkAll}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 text-xs font-bold hover:opacity-90 disabled:opacity-40 transition"
          >
            <CheckCheck className="w-3.5 h-3.5" /> Barchasini o'qilgan deb belgilash
          </button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 num">
        <div className="surface p-3.5">
          <div className="text-[11px] text-zinc-500 font-medium">O'qilmagan</div>
          <div className="text-2xl font-extrabold text-rose-600 mt-1">{data?.unread_count ?? 0}</div>
        </div>
        <div className="surface p-3.5">
          <div className="text-[11px] text-zinc-500 font-medium">Kartel signallari</div>
          <div className="text-2xl font-extrabold text-zinc-950 dark:text-white mt-1">{counts.cartel ?? 0}</div>
        </div>
        <div className="surface p-3.5">
          <div className="text-[11px] text-zinc-500 font-medium">Anomaliya & Zaxira</div>
          <div className="text-2xl font-extrabold text-amber-600 mt-1">
            {(counts.anomaly ?? 0) + (counts.stock_alert ?? 0)}
          </div>
        </div>
        <div className="surface p-3.5">
          <div className="text-[11px] text-zinc-500 font-medium">SIAT ML ogohlantirish</div>
          <div className="text-2xl font-extrabold text-emerald-600 mt-1">{counts.ml_forecast ?? 0}</div>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'all', label: `Barchasi (${data?.total ?? 0})` },
            { id: 'cartel', label: `Kartel (${counts.cartel ?? 0})` },
            { id: 'anomaly', label: `Anomaliya (${counts.anomaly ?? 0})` },
            { id: 'stock_alert', label: `Zaxira (${counts.stock_alert ?? 0})` },
            { id: 'ml_forecast', label: `ML Prognoz (${counts.ml_forecast ?? 0})` },
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setCategory(f.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                category === f.id
                  ? 'bg-zinc-950 dark:bg-emerald-600 text-white shadow-sm'
                  : 'bg-zinc-100 dark:bg-obsidian-850 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-obsidian-800'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <label className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-600 dark:text-zinc-300 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={unreadOnly}
            onChange={(e) => setUnreadOnly(e.target.checked)}
            className="rounded border-zinc-300 text-emerald-600 focus:ring-emerald-500"
          />
          Faqat o'qilmaganlar
        </label>
      </div>

      {/* Notification Feed */}
      {loading && !data ? (
        <div className="surface p-6 text-sm text-zinc-500">Bildirishnomalar yuklanmoqda...</div>
      ) : list.length === 0 ? (
        <div className="surface p-8 text-center text-sm text-zinc-500">
          Tanlangan filtr bo'yicha faol bildirishnomalar yo'q.
        </div>
      ) : (
        <div className="space-y-3">
          {list.map((n) => {
            const meta = CATEGORY_META[n.category] || CATEGORY_META.anomaly;
            const Icon = meta.icon;
            const f = n.factors || {};
            const targetTab = n.category === 'ml_forecast' ? 'forecast' : 'analytics';
            return (
              <div
                key={n.id}
                className={`surface p-4 space-y-3 transition-all ${
                  !n.is_read
                    ? 'border-l-4 border-l-rose-600 shadow-sm'
                    : 'opacity-75 border-l-4 border-l-zinc-200 dark:border-l-obsidian-700'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 max-w-3xl">
                    <div className="flex flex-wrap items-center gap-2">
                      {!n.is_read && <span className="w-2 h-2 rounded-full bg-rose-600 animate-pulse" />}
                      <span className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold ${SEVERITY_BADGE[n.severity] || SEVERITY_BADGE.medium}`}>
                        {SEVERITY_LABEL[n.severity] || n.severity}
                      </span>
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-bold ${meta.pill}`}>
                        <Icon className="w-3 h-3" /> {meta.label}
                      </span>
                      {n.confidence_score != null && (
                        <span className="px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-obsidian-800 text-zinc-700 dark:text-zinc-200 text-[10px] font-bold num">
                          Ishonchlilik: {n.confidence_score}/100
                        </span>
                      )}
                      <span className="text-[10px] text-zinc-400 font-mono">
                        {new Date(n.created_at).toLocaleString('uz-UZ')}
                      </span>
                    </div>
                    <h3 className="text-sm font-extrabold text-zinc-950 dark:text-white">{n.title_uz}</h3>
                    <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">{n.message_uz}</p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {onJumpToTab && (
                      <button
                        type="button"
                        onClick={() => onJumpToTab(targetTab)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-obsidian-700 text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-obsidian-800"
                      >
                        Tahlil <ArrowRight className="w-3 h-3" />
                      </button>
                    )}
                    {!n.is_read ? (
                      <button
                        type="button"
                        disabled={busyId === n.id}
                        onClick={() => handleMarkRead(n.id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> Tasdiqlash
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600">
                        <CheckCircle2 className="w-3.5 h-3.5" /> O'qilgan
                      </span>
                    )}
                  </div>
                </div>

                {/* Multi-Factor Evidence Chips */}
                <div className="flex flex-wrap gap-1.5 pt-2 border-t border-zinc-100 dark:border-obsidian-800 text-[11px] num">
                  {f.observed_jump_pct != null && (
                    <span className="px-2 py-0.5 rounded-md bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 font-semibold">
                      Haqiqiy sakrash: +{f.observed_jump_pct}%
                    </span>
                  )}
                  {f.ml_expected_pct != null && (
                    <span className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-semibold">
                      SIAT ML ({f.ml_model || f.model_name || 'Lasso'}) prognozi: {f.ml_expected_pct >= 0 ? '+' : ''}
                      {f.ml_expected_pct}%
                    </span>
                  )}
                  {f.excess_over_ml_pct != null && (
                    <span className="px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 font-semibold">
                      ML dan ortiqcha og'ish: +{f.excess_over_ml_pct} f.p.
                    </span>
                  )}
                  {f.stock_change_pct != null && (
                    <span className="px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 font-semibold">
                      Ombor chiqimi: {f.stock_change_pct}%
                    </span>
                  )}
                  {f.out_of_stock_pct != null && (
                    <span className="px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 font-semibold">
                      Tugagan do'konlar: {f.out_of_stock_stores}/{f.total_stores} ({f.out_of_stock_pct}%)
                    </span>
                  )}
                  {f.flagged_out_of_stock_pct != null && (
                    <span className="px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 font-semibold">
                      Klasterda tugagan: {f.flagged_out_of_stock_pct}% (bozor: {f.market_out_of_stock_pct}%)
                    </span>
                  )}
                  {f.control_jump_pct != null && (
                    <span className="px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-obsidian-800 text-zinc-700 dark:text-zinc-300 font-semibold">
                      Nazorat sotuvchisi: +{f.control_jump_pct}%
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
