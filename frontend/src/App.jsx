import React, { useState, useEffect } from 'react';
import { User, Store, ShieldCheck, RotateCcw, Sun, Moon } from 'lucide-react';
import { api } from './api/client';
import MizanLogo from './components/MizanLogo';
import ConsumerShell from './pages/consumer/ConsumerShell';
import StoreOwnerShell from './pages/store/StoreOwnerShell';
import InspectorShell from './pages/inspector/InspectorShell';
import JudgeMlLabModal from './components/JudgeMlLabModal';

export default function App() {
  const [role, setRole] = useState('consumer'); // consumer | store | inspector
  const [resetting, setResetting] = useState(false);
  const [versionKey, setVersionKey] = useState(0);
  const [mlLabOpen, setMlLabOpen] = useState(() => {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    return params.get('demo') === 'ml' || window.location.hash === '#ml-lab';
  });
  const [darkMode, setDarkMode] = useState(() => {
    if (typeof window === 'undefined') return false;
    return localStorage.getItem('mizan-theme') === 'dark';
  });

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'm') {
        e.preventDefault();
        setMlLabOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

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
    { id: 'consumer', label: "Iste'molchi", sub: 'Savat va narxlar', icon: User },
    { id: 'store', label: "Do'kon egasi", sub: 'Namuna Market', icon: Store },
    { id: 'inspector', label: "Qo'mita", sub: 'Nazorat & AI', icon: ShieldCheck },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F8FA] dark:bg-obsidian-950 transition-colors duration-200">
      {/* Clean Minimal Top Header */}
      <header className="sticky top-0 z-30 bg-white/90 dark:bg-obsidian-900/90 backdrop-blur-md border-b border-zinc-200/80 dark:border-obsidian-700/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          {/* Left: Brand + Subtle Demo Pill */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <MizanLogo size={38} />
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-[17px] font-extrabold tracking-tight text-zinc-950 dark:text-white">
                    Mizan AI
                  </h1>
                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-zinc-100 dark:bg-obsidian-800 text-zinc-600 dark:text-zinc-400 border border-zinc-200/80 dark:border-obsidian-700">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    Demo · Sintetik ma'lumotlar
                  </span>
                </div>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 hidden sm:block">
                  Shaffof narxlar va sog'lom raqobat platformasi
                </p>
              </div>
            </div>

            {/* Mobile utility actions */}
            <div className="flex lg:hidden items-center gap-1.5">
              <button
                type="button"
                disabled={resetting}
                onClick={handleResetDemo}
                title="Demo holatini tiklash"
                className="p-2 rounded-lg text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-obsidian-800 transition"
              >
                <RotateCcw className={`w-4 h-4 ${resetting ? 'animate-spin' : ''}`} />
              </button>
              <button
                type="button"
                onClick={() => setDarkMode((d) => !d)}
                title={darkMode ? "Yorug' rejim" : "Tungi rejim"}
                className="p-2 rounded-lg text-zinc-600 dark:text-amber-300 bg-zinc-100 dark:bg-obsidian-800 border border-zinc-200/80 dark:border-obsidian-700 transition"
              >
                {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Right: Segmented Role Switcher + Subtle Actions */}
          <div className="flex items-center gap-2.5">
            <nav className="flex-1 lg:flex-none grid grid-cols-3 gap-1 bg-zinc-100/90 dark:bg-obsidian-850 p-1 rounded-xl border border-zinc-200/80 dark:border-obsidian-700">
              {roles.map((r) => {
                const Icon = r.icon;
                const active = role === r.id;
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setRole(r.id)}
                    className={`flex items-center justify-center sm:justify-start gap-2 px-3 py-1.5 rounded-lg text-left transition-all duration-150 ${
                      active
                        ? 'bg-white dark:bg-obsidian-800 text-zinc-950 dark:text-white shadow-sm ring-1 ring-zinc-200/80 dark:ring-obsidian-700'
                        : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        active ? 'text-emerald-600 dark:text-emerald-400' : 'text-zinc-400 dark:text-zinc-500'
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate leading-tight">{r.label}</div>
                      <div className="text-[10px] text-zinc-400 dark:text-zinc-500 truncate hidden sm:block leading-tight">
                        {r.sub}
                      </div>
                    </div>
                  </button>
                );
              })}
            </nav>

            <div className="hidden lg:flex items-center gap-1.5 pl-1 border-l border-zinc-200 dark:border-obsidian-700">
              <button
                type="button"
                disabled={resetting}
                onClick={handleResetDemo}
                title="Demo holatini boshlang'ichga tiklash"
                className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-obsidian-800 transition"
              >
                <RotateCcw className={`w-3.5 h-3.5 ${resetting ? 'animate-spin' : ''}`} />
                <span>Tiklash</span>
              </button>
              <button
                type="button"
                onClick={() => setDarkMode((d) => !d)}
                title={darkMode ? "Yorug' rejim" : "Tungi rejim"}
                className="p-2 rounded-lg text-zinc-600 dark:text-amber-300 bg-zinc-100 dark:bg-obsidian-800 hover:bg-zinc-200/70 dark:hover:bg-obsidian-700 border border-zinc-200/70 dark:border-obsidian-700 transition"
              >
                {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main
        key={`${role}-${versionKey}`}
        className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 animate-fade-slide"
      >
        {role === 'consumer' && <ConsumerShell />}
        {role === 'store' && <StoreOwnerShell />}
        {role === 'inspector' && <InspectorShell />}
      </main>

      <footer className="border-t border-zinc-200/70 dark:border-obsidian-800 py-4 px-4 text-center text-[11px] text-zinc-400 dark:text-zinc-500">
        <span>
          Mizan AI · Competition &amp; Consumer Protection AI Challenge 2026 (Toshkent) · Demo: sintetik ma'lumotlar
        </span>
        <button
          type="button"
          onClick={() => setMlLabOpen(true)}
          title="Hakamlar uchun ML sinov oynasi (Ctrl+Shift+M)"
          className="ml-2 text-zinc-300 dark:text-zinc-700 hover:text-zinc-500 dark:hover:text-zinc-400 transition select-none"
        >
          · ML Lab
        </button>
      </footer>

      <JudgeMlLabModal open={mlLabOpen} onClose={() => setMlLabOpen(false)} />
    </div>
  );
}
