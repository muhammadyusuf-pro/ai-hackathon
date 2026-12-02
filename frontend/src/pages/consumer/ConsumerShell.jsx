import React, { useState, useEffect } from 'react';
import { Map, Tag, Wallet, AlertTriangle } from 'lucide-react';
import { DEMO_LOCATION } from '../../constants/uzbekistan';
import ConsumerHome from './ConsumerHome';
import DiscountsFeed from './DiscountsFeed';
import RewardsWallet from './RewardsWallet';
import ComplaintForm from './ComplaintForm';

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
        // If user is far outside Tashkent (e.g. testing from elsewhere), keep Tashkent demo coordinates usable
        const inTashkent = lat > 41.15 && lat < 41.45 && lon > 69.05 && lon < 69.45;
        if (inTashkent) {
          setLocation({ lat, lon, label: "Joriy GPS joylashuvingiz (Toshkent)" });
        } else {
          setLocation({ ...DEMO_LOCATION, label: "Chilonzor, Toshkent (demo hudud)" });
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
    { id: 'home', label: "Narxlar va do'konlar", icon: Map },
    { id: 'discounts', label: "Chegirmalar", icon: Tag },
    { id: 'wallet', label: "Hamyon (Keshbek)", icon: Wallet },
    { id: 'complaint', label: "Murojaat yuborish", icon: AlertTriangle },
  ];

  const handleStartComplaint = (store) => {
    setComplaintStore(store);
    setTab('complaint');
  };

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
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
              }`}
            >
              <Icon className="w-4 h-4" />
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
      {tab === 'discounts' && <DiscountsFeed />}
      {tab === 'wallet' && <RewardsWallet />}
      {tab === 'complaint' && (
        <ComplaintForm location={location} preselectedStore={complaintStore} />
      )}
    </div>
  );
}
