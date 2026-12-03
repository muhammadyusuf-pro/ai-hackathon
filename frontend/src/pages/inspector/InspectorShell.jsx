import React, { useEffect, useState } from 'react';
import { ShieldAlert, BarChart3, PlugZap, TrendingUp, BellRing, ArrowRight, Tag } from 'lucide-react';
import { api } from '../../api/client';
import InspectorCases from './InspectorCases';
import InspectorAnalytics from './InspectorAnalytics';
import IntegrationsPanel from './IntegrationsPanel';
import InflationForecastPanel from './InflationForecastPanel';
import CommitteeNotifications from './CommitteeNotifications';
import DiscountAuditPanel from './DiscountAuditPanel';

export default function InspectorShell() {
  const [tab, setTab] = useState('analytics');
  const [unreadCount, setUnreadCount] = useState(0);
  const [criticalUnread, setCriticalUnread] = useState(0);

  const refreshBadge = () => {
    api
      .getCommitteeNotifications('all', false)
      .then((res) => {
        setUnreadCount(res.unread_count || 0);
        setCriticalUnread(res.critical_unread_count || 0);
      })
      .catch(() => {});
  };

  useEffect(() => {
    refreshBadge();
  }, [tab]);

  const tabs = [
    { id: 'analytics', label: "Makro-analitika va Kartel", icon: BarChart3 },
    { id: 'notifications', label: "Bildirishnomalar", icon: BellRing, badge: unreadCount },
    { id: 'discount_audit', label: "Chegirma auditi", icon: Tag },
    { id: 'forecast', label: "Inflyatsiya prognozi (ML)", icon: TrendingUp },
    { id: 'cases', label: "Eskalatsiya qilingan ishlar", icon: ShieldAlert },
    { id: 'integrations', label: "Soliq va Markirovka", icon: PlugZap },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-zinc-200/80 dark:border-obsidian-700/80">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`shrink-0 inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold border-b-2 -mb-[5px] transition-all ${
                active
                  ? 'border-emerald-600 text-zinc-950 dark:text-white'
                  : 'border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              <Icon className={`w-4 h-4 ${active ? 'text-emerald-600 dark:text-emerald-400' : ''}`} />
              {t.label}
              {t.badge > 0 && (
                <span className="ml-0.5 px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-extrabold leading-none num">
                  {t.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {tab !== 'notifications' && unreadCount > 0 && (
        <div className="rounded-2xl border border-rose-200 dark:border-rose-900/70 bg-rose-50/80 dark:bg-rose-950/30 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs">
            <span className="w-8 h-8 rounded-xl bg-rose-600 text-white flex items-center justify-center shrink-0">
              <BellRing className="w-4 h-4" />
            </span>
            <div>
              <div className="font-extrabold text-rose-900 dark:text-rose-200">
                {unreadCount} ta yangi Qo'mita ogohlantirishi ({criticalUnread} ta kritik kartel / anomaliya)
              </div>
              <div className="text-[11px] text-rose-700/80 dark:text-rose-300/80">
                Narx sinxronligi, rasmiy SIAT ML prognoz og'ishi va zaxira o'zgarishlari asosida aniqlandi.
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setTab('notifications')}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 transition"
          >
            Bildirishnomalarni ochish <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {tab === 'analytics' && <InspectorAnalytics />}
      {tab === 'discount_audit' && <DiscountAuditPanel />}
      {tab === 'notifications' && (
        <CommitteeNotifications
          onUnreadChange={(u, c) => {
            setUnreadCount(u);
            setCriticalUnread(c);
          }}
          onJumpToTab={(target) => setTab(target)}
        />
      )}
      {tab === 'forecast' && <InflationForecastPanel />}
      {tab === 'cases' && <InspectorCases />}
      {tab === 'integrations' && <IntegrationsPanel />}
    </div>
  );
}
