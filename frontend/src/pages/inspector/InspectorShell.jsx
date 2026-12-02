import React, { useState } from 'react';
import { ShieldAlert, BarChart3, PlugZap } from 'lucide-react';
import InspectorCases from './InspectorCases';
import InspectorAnalytics from './InspectorAnalytics';
import IntegrationsPanel from './IntegrationsPanel';

export default function InspectorShell() {
  const [tab, setTab] = useState('analytics');

  const tabs = [
    { id: 'analytics', label: "Makro-analitika va Kartel", icon: BarChart3 },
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
            </button>
          );
        })}
      </div>

      {tab === 'analytics' && <InspectorAnalytics />}
      {tab === 'cases' && <InspectorCases />}
      {tab === 'integrations' && <IntegrationsPanel />}
    </div>
  );
}
