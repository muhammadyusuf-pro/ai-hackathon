import React, { useState, useEffect } from 'react';
import { User, Store, ShieldCheck, RotateCcw, Sun, Moon, Sparkles } from 'lucide-react';
import { api } from './api/client';
import MizanLogo from './components/MizanLogo';
import ConsumerShell from './pages/consumer/ConsumerShell';
import StoreOwnerShell from './pages/store/StoreOwnerShell';
import InspectorShell from './pages/inspector/InspectorShell';

export default function App() {
  const [role, setRole] = useState('consumer'); // consumer | store | inspector
  const [resetting, setResetting] = useState(false);
  const [versionKey, setVersionKey] = useState(0);
  const [darkMode, setDarkMode] = useState(() => {
    if (typeof window === 'undefined') return false;
    return localStorage.getItem('mizan-theme') === 'dark';
  });

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
      localStorage.setItem('mizan-theme', 'dark');
    } else {
      root.classList.remove('dark');
      localStorage.setItem('mizan-theme', 'light');
    }
  }, [darkMode]);

  const handleResetDemo = async () => {
    setResetting(true);
    try {
      await api.resetDemo();
      setVersionKey((k) => k + 1);
    } catch (e) {
      alert(e.message);
    } finally {
      setResetting(false);
    }
  };

  const roles = [
    { id: 'consumer', label: "Iste'molchi", sub: 'Dilnoza • Savat & my.gov.uz', icon: User },
    { id: 'store', label: "Do'kon egasi", sub: '"Namuna Market" MChJ', icon: Store },
    { id: 'inspector', label: "Qo'mita / Ombudsman", sub: 'X-API-Key • AI Nazorat', icon: ShieldCheck },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-gradient-to-b from-slate-50 via-slate-50 to-emerald-50/30 dark:from-slate-950 dark:via-slate-950 dark:to-slate-900 transition-colors duration-300">
      {/* Subtle Demo Synthetic Data Bar */}
      <div className="bg-slate-950 dark:bg-black text-slate-300 text-[11px] px-4 py-1.5 border-b border-slate-800">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-gradient-to-r from-amber-400 to-yellow-300 text-slate-950 font-extrabold uppercase text-[10px] tracking-wide">
              <Sparkles className="w-3 h-3" /> Demo: sintetik ma'lumotlar
            </span>
            <span className="hidden sm:inline">
              Barcha do'kon nomlari, STIR raqamlari va narxlar tanlov demosi uchun xayoliy yaratilgan (narx.stat.uz uslubida).
            </span>
          </div>
          <button
            type="button"
            disabled={resetting}
            onClick={handleResetDemo}
            className="inline-flex items-center gap-1 text-slate-300 hover:text-white underline disabled:opacity-50"
          >
            <RotateCcw className={`w-3 h-3 ${resetting ? 'animate-spin' : ''}`} />
            {resetting ? 'Tiklanmoqda...' : 'Demo holatini tiklash'}
          </button>
        </div>
      </div>

      {/* Striking Glassmorphic Header + Balance-Scale Logo + Theme Toggle + Role Switcher */}
      <header className="sticky top-0 z-30 bg-white/85 dark:bg-slate-900/85 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800 shadow-sm">
        <div className="max-w-7xl mx-auto px-3 sm:px-5 py-3 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <MizanLogo size={44} />
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-xl font-black tracking-tight bg-gradient-to-r from-emerald-600 via-teal-600 to-indigo-600 dark:from-emerald-400 dark:via-teal-300 dark:to-indigo-400 bg-clip-text text-transparent">
                    Mizan AI
                  </h1>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100/80 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-700">
                    Halol narx • Adolatli bozor
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Raqobatni rivojlantirish va iste'molchilar huquqlarini himoya qilish AI tizimi
                </p>
              </div>
            </div>

            {/* Mobile Theme Toggle */}
            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              title={darkMode ? "Yorug' mavzu" : "Qorong'i mavzu"}
              className="lg:hidden p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-amber-300 border border-slate-200 dark:border-slate-700 hover:scale-105 transition"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>

          <div className="flex items-center gap-2.5">
            {/* Role Switcher */}
            <nav className="flex-1 lg:flex-none grid grid-cols-3 gap-1.5 bg-slate-100/90 dark:bg-slate-800/90 p-1 rounded-2xl border border-slate-200 dark:border-slate-700">
              {roles.map((r) => {
                const Icon = r.icon;
                const active = role === r.id;
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setRole(r.id)}
                    className={`flex items-center justify-center sm:justify-start gap-2 px-3 py-2 rounded-xl text-left transition-all duration-200 ${
                      active
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-md ring-1 ring-emerald-500/30 scale-[1.01]'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        active
                          ? r.id === 'inspector'
                            ? 'text-indigo-500'
                            : r.id === 'store'
                            ? 'text-amber-500'
                            : 'text-emerald-500'
                          : 'text-slate-400'
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-bold truncate">{r.label}</div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate hidden sm:block">
                        {r.sub}
                      </div>
                    </div>
                  </button>
                );
              })}
            </nav>

            {/* Desktop Theme Toggle */}
            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              title={darkMode ? "Yorug' mavzuga o'tish" : "Qorong'i mavzuga o'tish"}
              className="hidden lg:inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-amber-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700 transition text-xs font-semibold"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              <span>{darkMode ? "Yorug'" : "Tungi"}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Animated Main Content */}
      <main key={`${role}-${versionKey}`} className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-5 py-5 animate-fade-slide">
        {role === 'consumer' && <ConsumerShell />}
        {role === 'store' && <StoreOwnerShell />}
        {role === 'inspector' && <InspectorShell />}
      </main>

      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 py-3 px-4 text-center text-[11px] text-slate-500 dark:text-slate-400">
        Mizan AI • Competition &amp; Consumer Protection AI Challenge 2026 (Toshkent) • Demo: sintetik ma'lumotlar
      </footer>
    </div>
  );
}
