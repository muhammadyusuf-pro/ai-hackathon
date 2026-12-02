import React, { useEffect, useState } from 'react';
import {
  Camera,
  Send,
  Shield,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  KeyRound,
  MessageSquare,
  Clock,
  Receipt,
  CheckCheck,
  Volume2,
} from 'lucide-react';
import { api } from '../../api/client';
import {
  COMPLAINT_TYPES,
  STATUS_LABELS,
  ESCALATION_REASON_LABELS,
  formatCountdownDays,
} from '../../constants/uzbekistan';
import VoiceRecorder from '../../components/VoiceRecorder';

export default function ComplaintForm({ location, preselectedStore }) {
  const [myGovSignedIn, setMyGovSignedIn] = useState(false);

  const [stores, setStores] = useState([]);
  const [products, setProducts] = useState([]);
  const [storeId, setStoreId] = useState(preselectedStore ? String(preselectedStore.store_id) : '1');
  const [productCode, setProductCode] = useState('milk');
  const [complaintType, setComplaintType] = useState('discount_not_honored');
  const [description, setDescription] = useState('');
  const [audioFile, setAudioFile] = useState(null);
  const [useDemoAudio, setUseDemoAudio] = useState(false);
  const [receiptCode, setReceiptCode] = useState('');
  const [files, setFiles] = useState([]);
  const [useDemoPhotos, setUseDemoPhotos] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [myComplaints, setMyComplaints] = useState([]);
  const [chatDrafts, setChatDrafts] = useState({});
  const [chatToast, setChatToast] = useState('');

  const loadHistory = () => {
    api.getUserComplaints(1).then(setMyComplaints).catch(() => {});
  };

  useEffect(() => {
    api.getAllStores().then(setStores).catch(console.error);
    api.getProducts().then(setProducts).catch(console.error);
    loadHistory();
  }, []);

  useEffect(() => {
    if (preselectedStore) {
      setStoreId(String(preselectedStore.store_id));
    }
  }, [preselectedStore]);

  const fillDemoScenario = () => {
    setMyGovSignedIn(true);
    setStoreId('1'); // Namuna Market
    setProductCode('milk');
    setComplaintType('discount_not_honored');
    setReceiptCode(`SLQ-2026-NM-${Math.floor(1000 + Math.random() * 8999)}`);
    setDescription(
      "Namuna Market do'konida ilovada sutga -15% chegirma e'lon qilingan, lekin rastada chegirma yo'q va kassada to'liq narx olindi (chek ilova qilindi)."
    );
    setUseDemoPhotos(true);
    setUseDemoAudio(true);
    setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setResult(null);
    if (!myGovSignedIn) {
      setError("Shikoyat yuborish uchun avval my.gov.uz (OneID) orqali tizimga kiring (demo tugma).");
      return;
    }
    if (!receiptCode.trim()) {
      setError("Dalil sifatida xarid cheki raqamini kiriting (chek shikoyatning haqiqiyligini tasdiqlaydi).");
      return;
    }

    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('user_id', '1');
      fd.append('store_id', storeId);
      fd.append('product_code', productCode);
      fd.append('complaint_type', complaintType);
      fd.append('description_text', description);
      fd.append('receipt_code', receiptCode.trim());
      fd.append('mygov_verified', 'true');
      fd.append('use_demo_photos', useDemoPhotos ? 'true' : 'false');
      fd.append('use_demo_audio', useDemoAudio ? 'true' : 'false');
      fd.append('lat', String(location.lat));
      fd.append('lon', String(location.lon));
      if (audioFile) {
        fd.append('voice_audio', audioFile);
      }
      for (const f of files) {
        fd.append('photos', f);
      }

      const res = await api.submitComplaint(fd);
      setResult(res);
      setAudioFile(null);
      loadHistory();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendChat = async (complaintId) => {
    const text = (chatDrafts[complaintId] || '').trim();
    if (!text) return;
    try {
      await api.sendConsumerChat(complaintId, text, 1);
      setChatDrafts((prev) => ({ ...prev, [complaintId]: '' }));
      loadHistory();
    } catch (e) {
      setChatToast(e.message);
    }
  };

  const handleCancelAgreement = async (complaintId) => {
    try {
      const res = await api.cancelConsumerComplaint(complaintId, 1);
      setChatToast(res.message_uz);
      loadHistory();
    } catch (e) {
      setChatToast(e.message);
    }
  };

  return (
    <div className="space-y-5">
      {/* my.gov.uz (OneID) Sign-Up Concept Banner */}
      <div
        className={`rounded-2xl border p-4 flex flex-wrap items-center justify-between gap-3 ${
          myGovSignedIn
            ? 'bg-emerald-50 border-emerald-300 text-emerald-950 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-100'
            : 'bg-indigo-50 border-indigo-300 text-indigo-950 dark:bg-indigo-950/40 dark:border-indigo-800 dark:text-indigo-100'
        }`}
      >
        <div className="flex items-start gap-2.5">
          <KeyRound className={`w-5 h-5 shrink-0 mt-0.5 ${myGovSignedIn ? 'text-emerald-600' : 'text-indigo-600'}`} />
          <div className="text-xs space-y-0.5">
            <div className="font-bold text-sm">
              {myGovSignedIn
                ? "my.gov.uz (OneID) orqali tasdiqlangan (Demo konsepsiya)"
                : "Shikoyat yuborish uchun my.gov.uz (OneID) orqali kirish talab etiladi"}
            </div>
            <p className="opacity-85">
              Konsepsiya: real tizimda foydalanuvchi soxta shikoyatlarni oldini olish uchun <strong>my.gov.uz (OneID)</strong> orqali
              identifikatsiyadan o'tadi, lekin <strong>do'kon egasi bilan chatda 100% anonim</strong> qoladi.
            </p>
          </div>
        </div>
        {!myGovSignedIn && (
          <button
            type="button"
            onClick={() => setMyGovSignedIn(true)}
            className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 shrink-0 shadow-sm"
          >
            my.gov.uz (OneID) orqali kirish (Demo)
          </button>
        )}
      </div>

      {/* 3-Day Mediation Flow Explanation */}
      <div className="bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-2xl p-3.5 text-xs text-amber-950 dark:text-amber-100 space-y-1">
        <div className="font-bold flex items-center gap-1.5">
          <Clock className="w-4 h-4 text-amber-600" /> 3 kunlik maxfiy kelishuv qoidasi:
        </div>
        <p>
          Chek, rasm va ovozli xabar bilan yuborilgan shikoyat <strong>to'g'ridan-to'g'ri do'kon egasiga</strong> boradi va
          <strong> 3 kun davomida davlat organlariga yuborilmaydi</strong>. Anonim chatda kelishib, shikoyatni bekor qilsangiz,
          <strong> hech qanday chora ko'rilmaydi</strong>. 3 kunda kelishilmasa, ish <strong>Biznes-ombudsman / Raqobat qo'mitasiga</strong> o'tadi.
        </p>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-bold text-slate-900 text-base">Soxta chegirma yoki qonunbuzarlik haqida shikoyat</h3>
            <p className="text-xs text-slate-500">
              Chek dalili majburiy • Rasm va audio to'g'ridan-to'g'ri do'kon egasiga yuboriladi • Shikoyatga ball berilmaydi.
            </p>
          </div>
          <button
            type="button"
            onClick={fillDemoScenario}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-100 text-amber-950 border border-amber-300 text-xs font-semibold hover:bg-amber-200"
          >
            <Sparkles className="w-3.5 h-3.5" /> 1-bosish: Demo shikoyatni to'ldirish
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Do'kon</label>
              <select
                value={storeId}
                onChange={(e) => setStoreId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                {stores.map((s) => (
                  <option key={s.store_id} value={s.store_id}>
                    {s.name} ({s.district}) — Reyting {s.honest_rating}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Mahsulot</label>
              <select
                value={productCode}
                onChange={(e) => setProductCode(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                {products.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.name_uz} ({p.unit_uz})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Shikoyat turi</label>
              <select
                value={complaintType}
                onChange={(e) => setComplaintType(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                {COMPLAINT_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* REQUIRED Receipt Proof */}
          <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/30 p-3.5 space-y-2">
            <label className="block text-xs font-bold text-emerald-950 dark:text-emerald-200 flex items-center gap-1.5">
              <Receipt className="w-4 h-4 text-emerald-600" /> Xarid cheki raqami / Fiskal QR (Majburiy dalil *)
            </label>
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                required
                value={receiptCode}
                onChange={(e) => setReceiptCode(e.target.value)}
                placeholder="Masalan: SLQ-2026-NM-4402"
                className="flex-1 min-w-[200px] rounded-xl border border-emerald-300 bg-white px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              <button
                type="button"
                onClick={() => setReceiptCode(`SLQ-2026-NM-${Math.floor(1000 + Math.random() * 8999)}`)}
                className="px-3 py-2 rounded-xl bg-white border border-emerald-300 text-emerald-800 text-xs font-semibold hover:bg-emerald-100"
              >
                Demo chek raqami qo'yish
              </button>
            </div>
          </div>

          {/* Direct Voice Audio Attachment (No STT/TTS API) */}
          <VoiceRecorder audioFile={audioFile} onAudioChange={setAudioFile} />

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Qo'shimcha izoh</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Masalan: Ilovada -15% chegirma e'lon qilingan, lekin kassada chegirma berilmadi..."
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          {/* Photo upload + Demo attachments */}
          <div className="rounded-xl border border-dashed border-slate-300 p-3.5 bg-slate-50/70 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                <Camera className="w-4 h-4 text-emerald-600" />
                <span>Dalil rasmlarini yuklash (rasta narxi, chek, yaroqlilik muddati)</span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={(e) => setFiles(Array.from(e.target.files || []))}
                  className="hidden"
                />
              </label>
              <div className="flex flex-wrap gap-2">
                <label className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-900 bg-amber-100 px-2.5 py-1 rounded-lg cursor-pointer">
                  <input
                    type="checkbox"
                    checked={useDemoPhotos}
                    onChange={(e) => setUseDemoPhotos(e.target.checked)}
                  />
                  Demo rasmlar
                </label>
                <label className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-900 bg-indigo-100 px-2.5 py-1 rounded-lg cursor-pointer">
                  <input
                    type="checkbox"
                    checked={useDemoAudio}
                    onChange={(e) => setUseDemoAudio(e.target.checked)}
                  />
                  Demo audio
                </label>
              </div>
            </div>
            {files.length > 0 && (
              <div className="text-xs text-emerald-700 font-medium">
                Tanlangan fayllar: {files.map((f) => f.name).join(', ')}
              </div>
            )}
          </div>

          {/* Privacy guarantee strip */}
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600 bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-xl px-3 py-2">
            <span className="inline-flex items-center gap-1 font-medium text-emerald-900 dark:text-emerald-200">
              <Shield className="w-3.5 h-3.5 text-emerald-600" /> Maxfiylik:
            </span>
            <span>✓ Do'kon chatida anonimsiz</span>
            <span>✓ Rasmlarda yuzlar avtomatik xiralashtiriladi</span>
            <span>✓ Audio fayl to'g'ridan-to'g'ri do'kon egasiga uzatiladi</span>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" /> {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-rose-600 text-white text-sm font-bold hover:bg-rose-700 disabled:opacity-50 shadow-sm"
          >
            <Send className="w-4 h-4" />
            {submitting ? 'Yuborilmoqda...' : "Do'konga maxfiy shikoyat yuborish (3 kun)"}
          </button>
        </form>
      </div>

      {/* Submission Confirmation Card */}
      {result && (
        <div className="bg-emerald-950 text-white rounded-2xl p-5 shadow-lg space-y-3 animate-scale-in">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="text-xs uppercase tracking-wider text-emerald-300 font-semibold">
                Murojaat #{result.complaint_id} qabul qilindi • Chek: {result.receipt_code}
              </div>
              <h4 className="text-lg font-bold mt-0.5">
                {result.store.llc_name} (STIR: {result.store.tax_id})
              </h4>
            </div>
            <div className="px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-center">
              <div className="text-[10px] uppercase font-semibold opacity-90">Xavf darajasi</div>
              <div className="text-2xl font-extrabold leading-none">{result.risk_score}</div>
            </div>
          </div>

          <p className="text-xs text-emerald-100">{result.message_uz}</p>

          {result.voice_audio_url && (
            <div className="bg-white/10 rounded-xl p-3 space-y-1">
              <div className="text-[11px] font-semibold text-emerald-200 flex items-center gap-1.5">
                <Volume2 className="w-3.5 h-3.5" /> Biriktirilgan ovozli xabar:
              </div>
              <audio controls src={result.voice_audio_url} className="h-9 w-full max-w-md" />
            </div>
          )}

          {result.is_escalated && (
            <div className="text-xs text-amber-300 font-semibold">
              Eskalatsiya sabablari:{' '}
              {result.escalation_reasons.map((r) => ESCALATION_REASON_LABELS[r] || r).join('; ')}
            </div>
          )}
        </div>
      )}

      {/* Consumer's Complaints + Anonymous Mediation Chat + Cancel Button */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm space-y-3">
        <h4 className="font-bold text-slate-900 text-base flex items-center gap-2">
          <MessageSquare className="w-5 h-5 text-emerald-600" /> Mening murojaatlarim va anonim do'kon chati
        </h4>

        {chatToast && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-950 text-xs font-semibold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" /> {chatToast}
          </div>
        )}

        {myComplaints.length === 0 ? (
          <div className="text-xs text-slate-500 py-4">Hozircha yuborilgan shikoyatlar yo'q.</div>
        ) : (
          <div className="space-y-4">
            {myComplaints.map((c) => {
              const st = STATUS_LABELS[c.status] || { text: c.status, cls: 'bg-slate-100 text-slate-700' };
              const canNegotiate = c.status === 'open_store' || c.status === 'resolved_by_store';
              return (
                <div key={c.id} className="p-4 rounded-2xl border border-slate-200 bg-slate-50/40 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-bold text-slate-900 text-sm">
                        #{c.id} • {c.store_name} ({c.llc_name})
                      </span>
                      {c.receipt_code && (
                        <span className="ml-2 text-[11px] font-mono text-slate-500">Chek: {c.receipt_code}</span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      {canNegotiate && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border border-amber-200/80 dark:border-amber-800 text-[11px] font-semibold">
                          <Clock className="w-3 h-3" /> {formatCountdownDays(c.remaining_seconds)}
                        </span>
                      )}
                      <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${st.cls}`}>{st.text}</span>
                    </div>
                  </div>

                  {c.voice_audio_url && (
                    <div className="flex items-center gap-2 bg-white rounded-xl border border-slate-200 p-2">
                      <Volume2 className="w-4 h-4 text-indigo-600 shrink-0" />
                      <audio controls src={c.voice_audio_url} className="h-8 flex-1 max-w-md" />
                    </div>
                  )}

                  {/* Anonymous Chat Thread */}
                  <div className="bg-white rounded-xl border border-slate-200 p-3 space-y-2">
                    <div className="text-[11px] font-semibold text-slate-500">
                      Anonim kelishuv chati (do'kon sizning ismingizni ko'rmaydi)
                    </div>
                    <div className="space-y-2 max-h-48 overflow-y-auto">
                      {(c.messages || []).map((m) => (
                        <div
                          key={m.id}
                          className={`p-2.5 rounded-xl text-xs max-w-[85%] ${
                            m.sender_role === 'consumer'
                              ? 'ml-auto bg-emerald-600 text-white'
                              : 'mr-auto bg-slate-100 text-slate-800 border border-slate-200'
                          }`}
                        >
                          <div className="text-[10px] font-bold opacity-80 mb-0.5">{m.sender_label}</div>
                          <div>{m.message_uz}</div>
                        </div>
                      ))}
                    </div>

                    {canNegotiate && (
                      <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
                        <input
                          type="text"
                          value={chatDrafts[c.id] || ''}
                          onChange={(e) => setChatDrafts((prev) => ({ ...prev, [c.id]: e.target.value }))}
                          placeholder="Do'kon vakiliga anonim xabar yozing..."
                          className="flex-1 min-w-[180px] rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => handleSendChat(c.id)}
                          className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-emerald-600 text-white text-xs font-semibold hover:opacity-90"
                        >
                          Yuborish
                        </button>
                      </div>
                    )}
                  </div>

                  {canNegotiate && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <span className="text-[11px] text-slate-600">
                        Do'kon bilan kelishdingizmi? Shikoyatni bekor qilsangiz, davlat organiga bormaydi va do'konga chora ko'rilmaydi.
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCancelAgreement(c.id)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 shadow-sm"
                      >
                        <CheckCheck className="w-4 h-4" /> Kelishdik — Shikoyatni bekor qilish
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
