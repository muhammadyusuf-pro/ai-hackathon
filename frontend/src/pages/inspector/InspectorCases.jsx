import React, { useEffect, useState } from 'react';
import {
  Scale,
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  XCircle,
  MapPin,
  FileText,
  Volume2,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { api } from '../../api/client';
import {
  COMPLAINT_TYPE_LABELS,
  STATUS_LABELS,
  ESCALATION_REASON_LABELS,
} from '../../constants/uzbekistan';

export default function InspectorCases() {
  const [queue, setQueue] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');

  const loadQueue = (preserveSelected = true) => {
    api
      .getInspectorCases()
      .then((res) => {
        setQueue(res);
        if (!preserveSelected || !selectedId) {
          if (res.cases?.length) setSelectedId(res.cases[0].id);
        }
      })
      .catch(console.error);
  };

  useEffect(() => {
    loadQueue(false);
  }, []);

  useEffect(() => {
    if (!selectedId) return;
    api.getInspectorCaseDetail(selectedId).then(setDetail).catch(console.error);
  }, [selectedId]);

  const handleDecision = async (decision) => {
    if (!selectedId) return;
    setBusy(true);
    try {
      const res = await api.submitInspectorDecision(selectedId, decision, note);
      setToast(res.message_uz);
      setNote('');
      loadQueue(true);
      const updated = await api.getInspectorCaseDetail(selectedId);
      setDetail(updated);
    } catch (e) {
      setToast(e.message);
    } finally {
      setBusy(false);
    }
  };

  if (!queue) return <div className="p-6 text-sm text-slate-500">Eskalatsiya qilingan ishlar yuklanmoqda...</div>;

  return (
    <div className="space-y-4">
      {/* Mandatory Legal Disclaimer Banner */}
      <div className="rounded-2xl bg-indigo-950 text-indigo-50 p-4 border border-indigo-800 flex items-start gap-3">
        <Scale className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
        <div className="text-xs leading-relaxed">
          <strong className="text-amber-300 uppercase tracking-wide">Qonuniy tamoyil: </strong>
          {queue.legal_disclaimer_uz}
        </div>
      </div>

      {toast && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-950 text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" /> {toast}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left: Escalated Cases Queue */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-3.5 shadow-sm space-y-2 max-h-[760px] overflow-y-auto">
          <div className="flex items-center justify-between px-1 pb-1 border-b border-slate-100">
            <h3 className="font-bold text-slate-900 text-sm">
              Faqat eskalatsiya qilingan ishlar ({queue.total_escalated})
            </h3>
            <span className="text-[11px] text-slate-500">Xavf × ishonch bo'yicha</span>
          </div>

          {queue.cases.map((c) => {
            const active = selectedId === c.id;
            const st = STATUS_LABELS[c.status] || { text: c.status, cls: 'bg-slate-100 text-slate-700' };
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => setSelectedId(c.id)}
                className={`w-full text-left rounded-xl border p-3 transition space-y-1.5 ${
                  active
                    ? 'border-indigo-500 bg-indigo-50/70 ring-2 ring-indigo-200'
                    : 'border-slate-200 hover:border-slate-300 bg-white'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-900 text-xs truncate">
                    #{c.id} • {c.llc_name}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[11px] font-extrabold shrink-0 ${
                      c.ai_risk_score >= 80 ? 'bg-rose-600 text-white' : 'bg-amber-500 text-white'
                    }`}
                  >
                    Xavf {c.ai_risk_score}
                  </span>
                </div>
                <div className="text-[11px] text-slate-500">
                  STIR: <span className="font-mono">{c.tax_id}</span> • {c.district} • 30k shikoyat:{' '}
                  <strong className={c.store_complaints_30d >= 10 ? 'text-rose-700' : ''}>
                    {c.store_complaints_30d}
                  </strong>
                </div>
                <div className="flex flex-wrap gap-1">
                  {(c.escalation_reasons || []).map((r) => (
                    <span key={r} className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-800 border border-rose-200 text-[10px] font-semibold">
                      {ESCALATION_REASON_LABELS[r] || r}
                    </span>
                  ))}
                  <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${st.cls}`}>{st.text}</span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Right: Evidence Package + 30-day Chart + Decision Controls */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm space-y-4">
          {!detail ? (
            <div className="text-sm text-slate-500 py-10 text-center">Ish tafsilotlarini ko'rish uchun chapdan tanlang</div>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-100">
                <div>
                  <div className="text-xs font-semibold text-indigo-700 uppercase">
                    Dalillar paketi • Ish #{detail.case.id}
                  </div>
                  <h3 className="text-lg font-extrabold text-slate-900 mt-0.5">{detail.store.llc_name}</h3>
                  <div className="text-xs text-slate-600 mt-0.5">
                    STIR: <strong className="font-mono">{detail.store.tax_id}</strong> • {detail.store.address}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <div className="px-3 py-1.5 rounded-xl bg-rose-600 text-white text-center">
                    <div className="text-[10px] uppercase opacity-90">AI Xavf</div>
                    <div className="text-xl font-extrabold leading-none">{detail.case.ai_risk_score}</div>
                  </div>
                  <div className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-800 text-center border border-slate-200">
                    <div className="text-[10px] uppercase text-slate-500">30k shikoyat</div>
                    <div className="text-xl font-extrabold leading-none text-rose-700">{detail.store.complaints_30d}</div>
                  </div>
                </div>
              </div>

              {/* Meta & Evidence */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                  <div className="font-bold text-slate-800 flex items-center gap-1">
                    <FileText className="w-3.5 h-3.5 text-indigo-600" /> Murojaat ma'lumotlari
                  </div>
                  <div>Tur: <strong>{COMPLAINT_TYPE_LABELS[detail.case.complaint_type] || detail.case.complaint_type}</strong></div>
                  <div>Mahsulot: <strong>{detail.case.product_name_uz}</strong></div>
                  {detail.case.receipt_code && (
                    <div>Chek dalili: <strong className="font-mono">{detail.case.receipt_code}</strong></div>
                  )}
                  <div>Vaqt: {new Date(detail.case.created_at).toLocaleString('uz-UZ')}</div>
                  <div>
                    Murojaatchi: <span className="font-mono">{detail.complainant.anonymized_id}</span> (my.gov.uz / ishonch:{' '}
                    <strong>{detail.complainant.trust_score}/100</strong>)
                  </div>
                  {detail.case.lat && (
                    <div className="flex items-center gap-1 text-slate-600">
                      <MapPin className="w-3 h-3" /> {detail.case.lat.toFixed(4)}, {detail.case.lon.toFixed(4)}
                    </div>
                  )}
                </div>

                <div className="p-3 rounded-xl bg-rose-50/70 border border-rose-200 space-y-1">
                  <div className="font-bold text-rose-900">AI faktik xulosalari (qaror emas):</div>
                  <ul className="list-disc pl-4 text-rose-950 space-y-0.5">
                    {(detail.case.ai_findings || []).map((f, i) => (
                      <li key={i}>{f}</li>
                    ))}
                  </ul>
                  <div className="pt-1 text-[11px] font-semibold text-rose-800">
                    Sabablar: {(detail.case.escalation_reasons || []).map((r) => ESCALATION_REASON_LABELS[r] || r).join('; ')}
                  </div>
                </div>
              </div>

              {detail.case.description_text && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-800">
                  <strong>Iste'molchi bayoni: </strong>
                  {detail.case.description_text}
                </div>
              )}

              {detail.case.voice_audio_url && (
                <div className="surface-subtle p-3 space-y-1.5">
                  <div className="text-xs font-semibold text-zinc-700 dark:text-zinc-200 flex items-center gap-1.5">
                    <Volume2 className="w-3.5 h-3.5 text-emerald-600" /> Biriktirilgan ovozli xabar (audio)
                  </div>
                  <audio controls src={detail.case.voice_audio_url} className="h-8 w-full max-w-md" />
                </div>
              )}

              {/* Evidence Photos */}
              {detail.case.photo_urls?.length > 0 && (
                <div>
                  <div className="text-xs font-semibold text-slate-700 mb-1.5">
                    Dalil fotosuratlari (yuzlar avtomatik xiralashtirilgan):
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {detail.case.photo_urls.map((url, idx) => (
                      <img key={idx} src={url} alt="Dalil" className="h-32 rounded-xl border border-slate-200 object-cover" />
                    ))}
                  </div>
                </div>
              )}

              {/* 3-day Anonymous Mediation Chat Transcript */}
              {detail.case.chat_messages?.length > 0 && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-1.5">
                  <div className="text-xs font-bold text-slate-800">
                    3 kunlik anonim kelishuv yozishmalari (kelishilmagan):
                  </div>
                  <div className="space-y-1.5 max-h-36 overflow-y-auto">
                    {detail.case.chat_messages.map((m) => (
                      <div key={m.id} className="text-xs bg-white border border-slate-200 rounded-lg p-2">
                        <span className="font-bold text-indigo-700">{m.sender_label}: </span>
                        <span className="text-slate-700">{m.message_uz}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Store 30-day Complaint History Chart */}
              <div className="rounded-xl border border-slate-200 p-3">
                <div className="text-xs font-bold text-slate-800 mb-2">
                  {detail.store.name} — so'nggi 30 kunlik shikoyatlar dinamikasi (jami: {detail.store.complaints_30d} ta)
                </div>
                <div className="h-40 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={detail.store_history_30d}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="date" tick={{ fontSize: 10 }} interval={4} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 10 }} width={24} />
                      <Tooltip />
                      <Bar dataKey="count" name="Shikoyatlar" fill="#e11d48" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Inspector Decision Box */}
              <div className="rounded-xl bg-indigo-50/70 border border-indigo-200 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-indigo-950 uppercase">
                    Inspektor qarori (qonun asosida)
                  </span>
                  {detail.case.inspector_decision && (
                    <span className="px-2 py-0.5 rounded-full bg-indigo-600 text-white text-[11px] font-bold">
                      Joriy qaror: {STATUS_LABELS[detail.case.inspector_decision]?.text || detail.case.inspector_decision}
                    </span>
                  )}
                </div>

                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Inspektor izohi (ixtiyoriy)..."
                  className="w-full rounded-xl border border-indigo-200 bg-white px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleDecision('warning_sent')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 text-slate-950 text-xs font-bold hover:bg-amber-400 disabled:opacity-50"
                  >
                    <AlertTriangle className="w-4 h-4" /> Ogohlantirish yuborish
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleDecision('inspection_scheduled')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 disabled:opacity-50"
                  >
                    <ClipboardCheck className="w-4 h-4" /> Tekshiruv tayinlash
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleDecision('closed_unfounded')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-200 text-slate-800 text-xs font-bold hover:bg-slate-300 disabled:opacity-50"
                  >
                    <XCircle className="w-4 h-4" /> Asossiz deb yopish
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
