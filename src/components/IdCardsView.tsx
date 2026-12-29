import React, { useEffect, useState } from 'react';
import {
  FileText,
  Printer,
  Shuffle,
  Upload,
} from 'lucide-react';
import { CARD_THEMES, CLASS_LIST, CodeMode, SchoolProfile, Student } from '../types';
import { formatIndoDate, getInitials } from '../data/seedData';
import { generateBarcodeDataUrl, generateQrDataUrl } from '../utils/codeUtils';
import { exportIdCardsWord } from '../utils/exportUtils';

interface IdCardsViewProps {
  students: Student[];
  profile: SchoolProfile;
  onUpdateStudentPhoto: (studentId: string, photoUrl: string) => void;
  onRandomizeThemes: () => void;
}

export const IdCardsView: React.FC<IdCardsViewProps> = ({
  students,
  profile,
  onUpdateStudentPhoto,
  onRandomizeThemes,
}) => {
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [codeDisplay, setCodeDisplay] = useState<CodeMode>('both');
  const [classFilter, setClassFilter] = useState<string>('all');
  const [qrMap, setQrMap] = useState<Record<string, string>>({});
  const [barcodeMap, setBarcodeMap] = useState<Record<string, string>>({});

  useEffect(() => {
    let active = true;
    const loadCodes = async () => {
      const nextQr: Record<string, string> = {};
      const nextBar: Record<string, string> = {};
      for (const s of students) {
        nextQr[s.id] = await generateQrDataUrl(s.nis);
        nextBar[s.id] = generateBarcodeDataUrl(s.nis);
      }
      if (active) {
        setQrMap(nextQr);
        setBarcodeMap(nextBar);
      }
    };
    void loadCodes();
    return () => {
      active = false;
    };
  }, [students]);

  const filtered = students.filter((s) => classFilter === 'all' || s.kelas === classFilter);

  const handlePhotoChange = (studentId: string, file?: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      onUpdateStudentPhoto(studentId, String(reader.result || ''));
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0F172A] tracking-tight">Cetak Kartu Scanner Siswa Massal</h1>
          <p className="text-sm text-slate-500 mt-1">
            Unggah foto siswa, pilih orientasi potret/lanskap, mode kode 2D/1D, dan acak tema warna kop & footer futuristik.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onRandomizeThemes}
            className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#EC4899] hover:opacity-95 text-white text-xs font-semibold flex items-center gap-1.5 shadow-sm cursor-pointer whitespace-nowrap"
          >
            <Shuffle className="w-4 h-4" />
            <span>Acak Warna Ceria</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="px-4 py-2 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold flex items-center gap-1.5 shadow-sm cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-4 h-4" />
            <span>Cetak / PDF</span>
          </button>
          <button
            type="button"
            onClick={() =>
              exportIdCardsWord({
                students: filtered,
                qrMap,
                barcodeMap,
                profile,
                orientation,
              })
            }
            className="px-4 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <FileText className="w-4 h-4 text-[#2563EB]" />
            <span>Download Word</span>
          </button>
        </div>
      </div>

      {/* Controls bar */}
      <div className="no-print bg-white rounded-2xl p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 bg-[#F1F5F9] p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setOrientation('portrait')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                orientation === 'portrait' ? 'bg-white text-[#2563EB] shadow-sm' : 'text-slate-600'
              }`}
            >
              Potret
            </button>
            <button
              type="button"
              onClick={() => setOrientation('landscape')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                orientation === 'landscape' ? 'bg-white text-[#2563EB] shadow-sm' : 'text-slate-600'
              }`}
            >
              Lanskap
            </button>
          </div>

          <div className="flex items-center gap-1 bg-[#F1F5F9] p-1 rounded-xl">
            {([
              { id: 'both', label: '2D & 1D' },
              { id: 'qr', label: 'QR 2D' },
              { id: 'barcode', label: 'Barcode 1D' },
            ] as const).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setCodeDisplay(m.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  codeDisplay === m.id ? 'bg-white text-[#2563EB] shadow-sm' : 'text-slate-600'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        <select
          value={classFilter}
          onChange={(e) => setClassFilter(e.target.value)}
          className="px-3 py-2 rounded-xl bg-[#F8FAFC] border border-slate-200 text-xs font-semibold text-slate-700"
        >
          <option value="all">Semua Kelas ({students.length} Kartu)</option>
          {CLASS_LIST.map((k) => (
            <option key={k} value={k}>Kelas {k}</option>
          ))}
        </select>
      </div>

      {/* Cards Grid */}
      <div
        className={`print-container grid gap-5 ${
          orientation === 'portrait'
            ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4'
            : 'grid-cols-1 md:grid-cols-2'
        }`}
      >
        {filtered.map((s, idx) => {
          const theme = CARD_THEMES[(s.cardThemeIndex ?? idx) % CARD_THEMES.length];
          const qr = qrMap[s.id];
          const bar = barcodeMap[s.id];

          return orientation === 'portrait' ? (
            <div
              key={s.id}
              className="bg-white rounded-3xl overflow-hidden shadow-[0_12px_28px_-10px_rgba(15,23,42,0.12)] flex flex-col justify-between break-inside-avoid"
            >
              {/* Colorful Futuristic Kop */}
              <div className="p-4 text-white text-center" style={{ background: theme.headerBg }}>
                <div className="flex items-center justify-center gap-2 mb-1">
                  {profile.logoUrl && (
                    <img src={profile.logoUrl} alt="Logo" className="w-6 h-6 object-contain bg-white rounded-md p-0.5" />
                  )}
                  <div className="text-xs font-bold tracking-wide uppercase truncate">{profile.name}</div>
                </div>
                <div className="text-[10px] opacity-90">Kartu Presensi Siswa · NPSN {profile.npsn}</div>
              </div>

              {/* Body */}
              <div className="p-4 flex-1 flex flex-col items-center text-center">
                <div className="relative group mb-2.5">
                  {s.photoUrl ? (
                    <img
                      src={s.photoUrl}
                      alt={s.name}
                      className="w-20 h-20 rounded-2xl object-cover shadow-md border-2 border-white"
                    />
                  ) : (
                    <div
                      className="w-20 h-20 rounded-2xl flex items-center justify-center font-bold text-xl shadow-inner"
                      style={{ backgroundColor: theme.badgeBg, color: theme.badgeText }}
                    >
                      {getInitials(s.name)}
                    </div>
                  )}
                  <label className="no-print absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-[#0F172A] text-white flex items-center justify-center cursor-pointer shadow-md hover:scale-105 transition-transform" title="Unggah foto siswa">
                    <Upload className="w-3.5 h-3.5" />
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => handlePhotoChange(s.id, e.target.files?.[0])}
                    />
                  </label>
                </div>

                <div className="text-sm font-bold text-[#0F172A] leading-snug">{s.name}</div>
                <div className="text-xs text-slate-500 font-mono mt-0.5 tabular-nums">
                  NIS {s.nis} · Kelas {s.kelas}
                </div>

                <div className="mt-3 flex flex-col items-center gap-2 w-full">
                  {(codeDisplay === 'qr' || codeDisplay === 'both') && qr && (
                    <img src={qr} alt={`QR ${s.nis}`} className="w-24 h-24 rounded-xl border border-slate-100 p-1 bg-white" />
                  )}
                  {(codeDisplay === 'barcode' || codeDisplay === 'both') && bar && (
                    <img src={bar} alt={`Barcode ${s.nis}`} className="h-11 max-w-full object-contain" />
                  )}
                </div>
              </div>

              {/* Colorful Futuristic Footer */}
              <div className="px-3 py-2.5 text-[10px] text-white text-center font-medium" style={{ background: theme.footerBg }}>
                {profile.phone} · Dicetak {formatIndoDate()}
              </div>
            </div>
          ) : (
            <div
              key={s.id}
              className="bg-white rounded-3xl overflow-hidden shadow-[0_12px_28px_-10px_rgba(15,23,42,0.12)] flex flex-col break-inside-avoid"
            >
              <div className="px-5 py-3 text-white flex items-center justify-between" style={{ background: theme.headerBg }}>
                <div className="flex items-center gap-2.5">
                  {profile.logoUrl && (
                    <img src={profile.logoUrl} alt="Logo" className="w-7 h-7 object-contain bg-white rounded-md p-0.5" />
                  )}
                  <div>
                    <div className="text-xs font-bold uppercase tracking-wide">{profile.name}</div>
                    <div className="text-[10px] opacity-90">Kartu Identitas & Scanner Presensi Siswa</div>
                  </div>
                </div>
                <div className="text-[11px] font-bold">Kelas {s.kelas}</div>
              </div>

              <div className="p-4 flex items-center gap-4">
                <div className="relative shrink-0">
                  {s.photoUrl ? (
                    <img src={s.photoUrl} alt={s.name} className="w-20 h-24 rounded-2xl object-cover border border-slate-200" />
                  ) : (
                    <div
                      className="w-20 h-24 rounded-2xl flex items-center justify-center font-bold text-xl"
                      style={{ backgroundColor: theme.badgeBg, color: theme.badgeText }}
                    >
                      {getInitials(s.name)}
                    </div>
                  )}
                  <label className="no-print absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-[#0F172A] text-white flex items-center justify-center cursor-pointer shadow-md" title="Unggah foto siswa">
                    <Upload className="w-3.5 h-3.5" />
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => handlePhotoChange(s.id, e.target.files?.[0])}
                    />
                  </label>
                </div>

                <div className="flex-1 min-w-0">
                  <div className="text-base font-bold text-[#0F172A] truncate">{s.name}</div>
                  <div className="text-xs text-slate-600 font-mono mt-0.5 tabular-nums">NIS: {s.nis}</div>
                  <div className="text-xs text-slate-500 mt-0.5 truncate">Wali: {s.parentName}</div>
                  {(codeDisplay === 'barcode' || codeDisplay === 'both') && bar && (
                    <img src={bar} alt={`Barcode ${s.nis}`} className="h-10 mt-2 max-w-[180px] object-contain" />
                  )}
                </div>

                {(codeDisplay === 'qr' || codeDisplay === 'both') && qr && (
                  <img src={qr} alt={`QR ${s.nis}`} className="w-20 h-20 rounded-xl border border-slate-100 p-1 shrink-0 bg-white" />
                )}
              </div>

              <div className="px-4 py-2 text-[10px] text-white flex items-center justify-between font-medium" style={{ background: theme.footerBg }}>
                <span className="truncate">{profile.address}</span>
                <span className="shrink-0 ml-2">NPSN {profile.npsn}</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
