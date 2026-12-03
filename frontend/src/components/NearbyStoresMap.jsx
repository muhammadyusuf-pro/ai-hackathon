import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { formatUzs } from '../constants/uzbekistan';

export default function NearbyStoresMap({ origin, stores, selectedStore, onSelectStore, radiusKm = 2.0 }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const layerGroupRef = useRef(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      center: [origin.lat, origin.lon],
      zoom: 14,
      scrollWheelZoom: false,
    });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19,
    }).addTo(map);
    mapRef.current = map;
    layerGroupRef.current = L.layerGroup().addTo(map);

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();

    // Dynamic radius circle matching selected distance filter
    L.circle([origin.lat, origin.lon], {
      radius: radiusKm * 1000,
      color: '#059669',
      fillColor: '#10b981',
      fillOpacity: 0.06,
      weight: 1.5,
      dashArray: '6 6',
    }).addTo(group);

    // User location marker
    L.circleMarker([origin.lat, origin.lon], {
      radius: 9,
      color: '#ffffff',
      weight: 3,
      fillColor: '#2563eb',
      fillOpacity: 1,
    })
      .bindPopup('<b>Sizning joylashuvingiz</b><br/>Chilonzor, Toshkent')
      .addTo(group);

    // Store markers
    for (const st of stores || []) {
      const isSelected = selectedStore?.store_id === st.store_id;
      const color = isSelected ? '#dc2626' : st.is_honest_price ? '#059669' : '#d97706';
      const marker = L.circleMarker([st.lat, st.lon], {
        radius: isSelected ? 11 : 8,
        color: '#ffffff',
        weight: 2.5,
        fillColor: color,
        fillOpacity: 0.95,
      }).addTo(group);

      marker.bindPopup(
        `<div style="font-size:12px;font-family:'Plus Jakarta Sans',sans-serif;">
          <b>${st.name}</b> ${st.is_honest_price ? '<span style="color:#059669;font-weight:700;">· Adolatli narx</span>' : ''}<br/>
          Savat: <b>${formatUzs(st.discounted_price_uzs)}</b><br/>
          Masofa: ${st.distance_km} km · Reyting: ${st.honest_rating}/100
        </div>`
      );
      marker.on('click', () => onSelectStore?.(st));
    }

    // Draw route polyline when "Take me there" is clicked
    if (selectedStore) {
      const midLat = (origin.lat + selectedStore.lat) / 2 + 0.0005;
      const midLon = (origin.lon + selectedStore.lon) / 2 - 0.0004;
      L.polyline(
        [
          [origin.lat, origin.lon],
          [midLat, midLon],
          [selectedStore.lat, selectedStore.lon],
        ],
        {
          color: '#2563eb',
          weight: 4,
          dashArray: '8 6',
          opacity: 0.9,
        }
      ).addTo(group);

      map.fitBounds(
        [
          [origin.lat, origin.lon],
          [selectedStore.lat, selectedStore.lon],
        ],
        { padding: [45, 45], maxZoom: 16 }
      );
    } else {
      map.setView([origin.lat, origin.lon], 14);
    }
  }, [origin, stores, selectedStore, radiusKm]);

  return (
    <div className="relative">
      <div ref={containerRef} className="w-full h-72 sm:h-80 border border-slate-200 rounded-xl shadow-inner" />
      <div className="flex flex-wrap items-center gap-3 mt-2 text-xs text-slate-600">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-full bg-blue-600 inline-block" /> Siz
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-full bg-emerald-600 inline-block" /> Adolatli narx (80+)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-full bg-amber-500 inline-block" /> Oddiy do'kon
        </span>
        {selectedStore && (
          <span className="inline-flex items-center gap-1.5 text-blue-700 font-medium">
            Yo'nalish chizildi → {selectedStore.name} ({selectedStore.distance_km} km)
          </span>
        )}
      </div>
    </div>
  );
}
