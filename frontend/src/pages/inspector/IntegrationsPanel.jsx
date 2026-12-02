import React, { useState } from 'react';
import { QrCode, Barcode, PlugZap } from 'lucide-react';
import { api } from '../../api/client';
import { formatUzs } from '../../constants/uzbekistan';

export default function IntegrationsPanel() {
  const [qrCode, setQrCode] = useState('SLQ-2026-HALOL-7741');
  const [soliqRes, setSoliqRes] = useState(null);

  const [markCode, setMarkCode] = useState('UZ-MARK-YOG-EXP-003');
  const [markRes, setMarkRes] = useState(null);

  const checkSoliq = async () => {
    const res = await api.verifySoliqReceipt(qrCode);
    setSoliqRes(res);
  };

  const checkMarking = async () => {
    const res = await api.verifyProductMarking(markCode);
    setMarkRes(res);
  };

  return (
    <div className="space-y-4">
      <div className="p-3.5 rounded-xl bg-slate-900 text-slate-100 text-xs flex items-center gap-2">
        <PlugZap className="w-4 h-4 text-emerald-400 shrink-0" />
        <span>
          <strong>Integratsiyaga tayyor (Mock REST endpoints):</strong> Soliq qo'mitasi fiskal chek QR tizimi va
          Raqamli Markirovka (yaroqlilik/asllik) servislari uchun tayyor API ulagichlar.
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Soliq Receipt Verifier */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm space-y-3">
          <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
            <QrCode className="w-4 h-4 text-emerald-600" /> Soliq QR Chek Tekshiruvi
          </h3>
          <div className="text-[11px] font-mono text-slate-500">POST /api/integrations/soliq/verify-receipt</div>
          <div className="flex gap-2">
            <input
              type="text"
              value={qrCode}
              onChange={(e) => setQrCode(e.target.value)}
              className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs font-mono"
            />
            <button
              type="button"
              onClick={checkSoliq}
              className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700"
            >
              Tekshirish
            </button>
          </div>
          {soliqRes && (
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs space-y-1">
              <div><strong>Subyekt:</strong> {soliqRes.llc_name} (STIR: {soliqRes.tax_id})</div>
              <div><strong>Tasdiqlangan summa:</strong> {formatUzs(soliqRes.paid_total_uzs)}</div>
              <div><strong>Holat:</strong> ✅ Fiskal chek tasdiqlandi ({soliqRes.source})</div>
            </div>
          )}
        </div>

        {/* Product Marking Verifier */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm space-y-3">
          <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
            <Barcode className="w-4 h-4 text-indigo-600" /> Raqamli Markirovka Tekshiruvi
          </h3>
          <div className="text-[11px] font-mono text-slate-500">POST /api/integrations/marking/verify-product</div>
          <div className="flex gap-2">
            <input
              type="text"
              value={markCode}
              onChange={(e) => setMarkCode(e.target.value)}
              className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs font-mono"
            />
            <button
              type="button"
              onClick={checkMarking}
              className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700"
            >
              Tekshirish
            </button>
          </div>
          <div className="flex gap-2 text-[11px]">
            <button
              type="button"
              onClick={() => setMarkCode('UZ-MARK-YOG-EXP-003')}
              className="text-rose-700 underline"
            >
              Muddati o'tgan yogurt kodi
            </button>
            <button
              type="button"
              onClick={() => setMarkCode('UZ-MARK-MILK-OK-991')}
              className="text-emerald-700 underline"
            >
              Yaroqli sut kodi
            </button>
          </div>
          {markRes && (
            <div
              className={`rounded-xl border p-3 text-xs space-y-1 ${
                markRes.expiry_status === 'expired'
                  ? 'bg-rose-50 border-rose-300 text-rose-950'
                  : 'bg-emerald-50 border-emerald-300 text-emerald-950'
              }`}
            >
              <div><strong>Mahsulot:</strong> {markRes.product_name_uz} (Partiya: {markRes.batch_number})</div>
              <div><strong>Yaroqlilik muddati:</strong> {markRes.expiry_date}</div>
              <div className="font-bold">{markRes.status_note_uz}</div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
