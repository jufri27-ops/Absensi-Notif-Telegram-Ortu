import React, { useState } from 'react';
import { Check, Code2, Copy, Download } from 'lucide-react';
import { CODE_GS_CODE, INDEX_HTML_CODE, SETUP_GS_CODE } from '../data/appsScriptCode';

type ScriptFileId = 'Code.gs' | 'Setup.gs' | 'Index.html';

const FILES: { id: ScriptFileId; label: string; desc: string; code: string; mime: string }[] = [
  {
    id: 'Setup.gs',
    label: 'Setup.gs',
    desc: 'Membuat sheet, header, data awal, konfigurasi & trigger otomatis.',
    code: SETUP_GS_CODE,
    mime: 'text/plain;charset=utf-8',
  },
  {
    id: 'Code.gs',
    label: 'Code.gs',
    desc: 'Backend utama doGet, login 5 peran, CRUD batch, Telegram API & laporan.',
    code: CODE_GS_CODE,
    mime: 'text/plain;charset=utf-8',
  },
  {
    id: 'Index.html',
    label: 'Index.html',
    desc: 'Antarmuka Web App responsif (CSS & JS inline) untuk Google Apps Script.',
    code: INDEX_HTML_CODE,
    mime: 'text/html;charset=utf-8',
  },
];

export const AppsScriptView: React.FC = () => {
  const [activeId, setActiveId] = useState<ScriptFileId>('Setup.gs');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const activeFile = FILES.find((f) => f.id === activeId) || FILES[0];

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeFile.code);
      setCopiedId(activeFile.id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleDownload = (file: (typeof FILES)[number]) => {
    const blob = new Blob([file.code], { type: file.mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = file.id;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0F172A] tracking-tight">Kode Google Apps Script</h1>
          <p className="text-sm text-slate-500 mt-1">
            Salin atau unduh file <span className="font-mono font-semibold text-slate-700">Setup.gs</span>, <span className="font-mono font-semibold text-slate-700">Code.gs</span>, dan <span className="font-mono font-semibold text-slate-700">Index.html</span> untuk dideploy ke Google Sheets.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {FILES.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => handleDownload(f)}
              className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[#2563EB]" />
              <span>{f.id}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Quick deployment steps */}
      <div className="bg-white rounded-3xl p-5 shadow-[0_8px_24px_-10px_rgba(15,23,42,0.08)] grid grid-cols-1 md:grid-cols-3 gap-4 text-xs text-slate-600">
        <div>
          <div className="font-bold text-[#0F172A] mb-1">1. Siapkan Google Sheets</div>
          <p>Buat spreadsheet baru, lalu buka menu <strong>Ekstensi → Apps Script</strong>.</p>
        </div>
        <div>
          <div className="font-bold text-[#0F172A] mb-1">2. Tempel 3 File & Jalankan Setup</div>
          <p>Buat file <span className="font-mono">Setup.gs</span>, <span className="font-mono">Code.gs</span>, dan <span className="font-mono">Index.html</span>. Jalankan fungsi <span className="font-mono">setupAwal()</span> sekali.</p>
        </div>
        <div>
          <div className="font-bold text-[#0F172A] mb-1">3. Deploy sebagai Web App</div>
          <p>Klik <strong>Deploy → Deployment baru → Aplikasi web</strong> (akses: Siapa saja) dan simpan URL Web App.</p>
        </div>
      </div>

      {/* Code Viewer */}
      <div className="bg-white rounded-3xl overflow-hidden shadow-[0_8px_24px_-10px_rgba(15,23,42,0.08)]">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-100">
          <div className="flex items-center gap-1.5 bg-[#F1F5F9] p-1 rounded-xl">
            {FILES.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setActiveId(f.id)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold font-mono flex items-center gap-1.5 cursor-pointer transition-colors ${
                  activeId === f.id ? 'bg-white text-[#2563EB] shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Code2 className="w-3.5 h-3.5" />
                <span>{f.label}</span>
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => void handleCopy()}
            className="px-4 py-2 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            {copiedId === activeFile.id ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedId === activeFile.id ? 'Tersalin!' : `Salin ${activeFile.id}`}</span>
          </button>
        </div>

        <div className="px-5 py-2.5 bg-[#F8FAFC] border-b border-slate-100 text-xs text-slate-600">
          {activeFile.desc}
        </div>

        <pre className="p-5 bg-[#0F172A] text-slate-100 text-xs font-mono leading-relaxed overflow-x-auto max-h-[560px]">
          <code>{activeFile.code}</code>
        </pre>
      </div>
    </div>
  );
};
