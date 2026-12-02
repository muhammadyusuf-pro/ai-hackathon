import React, { useState, useRef } from 'react';
import { Mic, Square, Trash2, Upload } from 'lucide-react';

/**
 * Direct audio recorder / uploader — zero external STT/TTS APIs.
 * Passes the recorded audio Blob or chosen audio file straight to the complaint form
 * so the store owner & inspector can play it directly.
 */
export default function VoiceRecorder({ audioFile, onAudioChange }) {
  const [recording, setRecording] = useState(false);
  const [previewUrl, setPreviewUrl] = useState('');
  const [error, setError] = useState('');
  const mediaRecorderRef = useRef(null);
  const chunksRef = useRef([]);

  const startRecording = async () => {
    setError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      chunksRef.current = [];
      mr.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      mr.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: 'audio/webm' });
        const file = new File([blob], 'ovozli_xabar.webm', { type: 'audio/webm' });
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        setPreviewUrl(URL.createObjectURL(blob));
        onAudioChange(file);
      };
      mr.start();
      mediaRecorderRef.current = mr;
      setRecording(true);
    } catch {
      setError("Mikrofonga ruxsat berilmadi. Audio fayl yuklashingiz mumkin.");
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && recording) {
      mediaRecorderRef.current.stop();
      setRecording(false);
    }
  };

  const handleFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(URL.createObjectURL(file));
    onAudioChange(file);
  };

  const handleClear = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl('');
    onAudioChange(null);
  };

  return (
    <div className="rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/50 dark:bg-indigo-950/30 p-3 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-semibold text-indigo-950 dark:text-indigo-200">
          Ovozli xabar biriktirish (to'g'ridan-to'g'ri audio, STT/TTS ishlatilmaydi)
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!recording ? (
            <button
              type="button"
              onClick={startRecording}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700"
            >
              <Mic className="w-3.5 h-3.5" /> Audio yozish
            </button>
          ) : (
            <button
              type="button"
              onClick={stopRecording}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold animate-pulse"
            >
              <Square className="w-3.5 h-3.5" /> To'xtatish
            </button>
          )}

          <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-indigo-300 dark:border-indigo-700 text-indigo-800 dark:text-indigo-200 text-xs font-semibold cursor-pointer hover:bg-indigo-50">
            <Upload className="w-3.5 h-3.5" /> Audio yuklash
            <input type="file" accept="audio/*" onChange={handleFileUpload} className="hidden" />
          </label>
        </div>
      </div>

      {error && <p className="text-xs text-rose-600">{error}</p>}

      {audioFile && previewUrl && (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <audio controls src={previewUrl} className="h-9 flex-1 min-w-[200px]" />
          <button
            type="button"
            onClick={handleClear}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-100 text-rose-800 text-xs font-semibold hover:bg-rose-200"
          >
            <Trash2 className="w-3.5 h-3.5" /> O'chirish
          </button>
        </div>
      )}
    </div>
  );
}
