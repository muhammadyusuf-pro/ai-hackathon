import React, { useState, useEffect } from 'react';
import { Map, Tag, Wallet, AlertTriangle, TrendingUp } from 'lucide-react';
import { DEMO_LOCATION } from '../../constants/uzbekistan';
import ConsumerHome from './ConsumerHome';
import DiscountsFeed from './DiscountsFeed';
import RewardsWallet from './RewardsWallet';
import ComplaintForm from './ComplaintForm';
import PriceForecast from './PriceForecast';

export default function ConsumerShell() {
  const [tab, setTab] = useState('home');
  const [location, setLocation] = useState(DEMO_LOCATION);
  const [complaintStore, setComplaintStore] = useState(null);

  const requestGeo = () => {
    if (!navigator.geolocation) {
      setLocation(DEMO_LOCATION);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lon = pos.coords.longitude;
        const inTashkent = lat > 41.15 && lat < 41.45 && lon > 69.05 && lon < 69.45;
        if (inTashkent) {
          setLocation({ lat, lon, label: "Joriy GPS joylashuv · Toshkent" });
        } else {
          setLocation({ ...DEMO_LOCATION, label: "Chilonzor · Toshkent" });
        }
      },
      () => {
        setLocation(DEMO_LOCATION);
      },
      { timeout: 3500 }
    );
  };

  useEffect(() => {
    requestGeo();
  }, []);

  const tabs = [
    { id: 'home', label: "Narxlar va savat", icon: Map },
    { id: 'forecast', label: "Narx prognozi (ML)", icon: TrendingUp },
    { id: 'discounts', label: "Chegirmalar", icon: Tag },
    { id: 'wallet', label: "Keshbek hamyon", icon: Wallet },
    { id: 'complaint', label: "Murojaat", icon: AlertTriangle },
  ];

  const handleStartComplaint = (store) => {
    setComplaintStore(store);
    setTab('complaint');
  };

  return (
    <div className="space-y-6">
      {/* Clean Underline/Pill Tab Bar */}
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

      {tab === 'home' && (
        <ConsumerHome
          location={location}
          onRequestGeo={requestGeo}
          onStartComplaint={handleStartComplaint}
        />
      )}
      {tab === 'forecast' && <PriceForecast />}
      {tab === 'discounts' && <DiscountsFeed />}
      {tab === 'wallet' && <RewardsWallet />}
      {tab === 'complaint' && (
        <ComplaintForm location={location} preselectedStore={complaintStore} />
      )}
    </div>
  );
}
