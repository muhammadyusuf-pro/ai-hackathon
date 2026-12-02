import React, { useState } from 'react';
import { ShieldAlert, BarChart3, PlugZap } from 'lucide-react';
import InspectorCases from './InspectorCases';
import InspectorAnalytics from './InspectorAnalytics';
import IntegrationsPanel from './IntegrationsPanel';

export default function InspectorShell() {
  const [tab, setTab] = useState('analytics');

  const tabs = [
    { id: 'analytics', label: "KPI, Anomaliya, Kartel & Laspeyres", icon: BarChart3 },
    { id: 'cases', label: "Eskalatsiya qilingan ishlar", icon: ShieldAlert },
    { id: 'integrations', label: "Soliq & Markirovka (Mock)", icon: PlugZap },
  ];

  return (
    <div className="space-y-4">
      <div className="flex gap-2 overflow-x-auto pb-1">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`shrink-0 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold transition ${
                active
                  ? 'bg-indigo-700 text-white shadow-sm'
                  : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
              }`}
            >
              <Icon className="w-4 h-4" /> {t.label}
            </button>
          );
        })}
      </div>

      {tab === 'cases' && <InspectorCases />}
      {tab === 'analytics' && <InspectorAnalytics />}
      {tab === 'integrations' && <IntegrationsPanel />}
    </div>
  );
}
