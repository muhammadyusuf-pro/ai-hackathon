export const DEMO_LOCATION = {
  lat: 41.2856,
  lon: 69.2036,
  label: "Chilonzor tumani, Toshkent (demo joylashuv)",
};

export const COMPLAINT_TYPES = [
  { value: 'discount_not_honored', label: "Soxta chegirma / Chegirma berilmadi" },
  { value: 'expired_product', label: "Muddati o'tgan mahsulot" },
  { value: 'price_mismatch', label: "Rasta va kassa narxi farq qiladi" },
  { value: 'other', label: "Boshqa" },
];

export const COMPLAINT_TYPE_LABELS = Object.fromEntries(
  COMPLAINT_TYPES.map((t) => [t.value, t.label])
);

export const STATUS_LABELS = {
  open_store: { text: "3 kunlik kelishuv (faqat do'konda)", cls: "bg-amber-100 text-amber-800" },
  cancelled_by_agreement: { text: "Kelishuv bilan bekor qilindi (chora yo'q)", cls: "bg-emerald-100 text-emerald-800" },
  resolved_by_store: { text: "Do'kon yechim taklif qildi", cls: "bg-teal-100 text-teal-800" },
  escalated: { text: "Qo'mita / Biznes-ombudsmanga yuborildi", cls: "bg-rose-100 text-rose-800" },
  warning_sent: { text: "Ogohlantirish yuborildi", cls: "bg-orange-100 text-orange-800" },
  inspection_scheduled: { text: "Tekshiruv tayinlandi", cls: "bg-indigo-100 text-indigo-800" },
  closed_unfounded: { text: "Asossiz deb yopildi", cls: "bg-slate-200 text-slate-700" },
};

export const ESCALATION_REASON_LABELS = {
  sla_timeout_3d: "3 kunda kelishilmadi → Biznes-ombudsman / Qo'mita",
  sla_timeout_24h: "Muddat o'tdi → Qo'mita",
  repeat_offence_30d: "Takroriy buzilish (30 kunda 10+)",
  safety_expired_food: "Oziq-ovqat xavfsizligi (muddati o'tgan)",
};

export function formatUzs(value) {
  if (value == null) return "0 so'm";
  return `${Math.round(value).toLocaleString('ru-RU')} so'm`;
}

export function formatCountdownDays(seconds) {
  if (!seconds || seconds <= 0) return "3 kunlik muddat tugagan";
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (d > 0) return `${d} kun ${h} soat qoldi`;
  return `${h} soat ${m} daq qoldi`;
}

export function speakUzbek(text) {
  if (!text || typeof window === 'undefined' || !('speechSynthesis' in window)) return false;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    const voices = window.speechSynthesis.getVoices() || [];
    const uzVoice = voices.find((v) => v.lang?.toLowerCase().startsWith('uz'))
      || voices.find((v) => v.lang?.toLowerCase().startsWith('tr'))
      || voices.find((v) => v.lang?.toLowerCase().startsWith('ru'));
    if (uzVoice) utter.voice = uzVoice;
    utter.lang = uzVoice ? uzVoice.lang : 'uz-UZ';
    utter.rate = 0.98;
    window.speechSynthesis.speak(utter);
    return true;
  } catch {
    return false;
  }
}
