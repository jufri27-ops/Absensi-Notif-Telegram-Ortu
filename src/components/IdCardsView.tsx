import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileText,
  Printer,
  Shuffle,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import { CARD_THEMES, CLASS_LIST, CodeMode, SchoolProfile, Student } from '../types';
import { formatIndoDate, getInitials } from '../data/seedData';
import { generateBarcodeDataUrl, generateQrDataUrl } from '../utils/codeUtils';
import {
  downloadIdCardsPdf,
  exportIdCardsWord,
  printIdCardsIsoId1,
} from '../utils/exportUtils';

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
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>('landscape');
  const [codeDisplay, setCodeDisplay] = useState<CodeMode>('both');
  const [classFilter, setClassFilter] = useState<string>('all');
  const [qrMap, setQrMap] = useState<Record<string, string>>({});
  const [barcodeMap, setBarcodeMap] = useState<Record<string, string>>({});
  const [previewOpen, setPreviewOpen] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [singlePickerOpen, setSinglePickerOpen] = useState(false);
  const [pickerClass, setPickerClass] = useState<string>('all');
  const [pickerStudentId, setPickerStudentId] = useState<string>('');
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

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

  useEffect(() => {
    if (!previewOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (singlePickerOpen) {
          setSinglePickerOpen(false);
        } else {
          setPreviewOpen(false);
          setSelectedStudentId(null);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [previewOpen, singlePickerOpen]);

  const availableClasses = Array.from(
    new Set([...CLASS_LIST, ...students.map((s) => s.kelas).filter(Boolean)]),
  );

  const filtered = students.filter((s) => classFilter === 'all' || s.kelas === classFilter);
  const selectedStudent = selectedStudentId
    ? students.find((s) => s.id === selectedStudentId) || null
    : null;
  const activePreviewStudents = selectedStudent ? [selectedStudent] : filtered;

  const pickerClassStudents = students
    .filter((s) => pickerClass === 'all' || s.kelas === pickerClass)
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name, 'id'));
  const pickerChosenStudent = pickerClassStudents.find((s) => s.id === pickerStudentId) || null;

  const isPortrait = orientation === 'portrait';
  const sizeLabel = isPortrait
    ? '53,98 × 85,60 mm (5,4 × 8,56 cm · Potret)'
    : '85,60 × 53,98 mm (8,56 × 5,4 cm · Lanskap)';
  const perPage = isPortrait ? 9 : 8;

  const flashNotice = (type: 'success' | 'error', text: string) => {
    setNotice({ type, text });
    window.setTimeout(() => {
      setNotice((curr) => (curr && curr.text === text ? null : curr));
    }, 4500);
  };

  const handlePhotoChange = (studentId: string, file?: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      onUpdateStudentPhoto(studentId, String(reader.result || ''));
    };
    reader.readAsDataURL(file);
  };

  const closePreview = () => {
    setSinglePickerOpen(false);
    setPreviewOpen(false);
    setSelectedStudentId(null);
  };

  const handleOpenPrintPreview = () => {
    if (filtered.length === 0) {
      flashNotice('error', 'Belum ada siswa pada kelas yang dipilih untuk dicetak.');
      return;
    }
    setSelectedStudentId(null);
    setPreviewOpen(true);
  };

  const handleOpenSinglePicker = () => {
    const initialClass = selectedStudent?.kelas || (classFilter !== 'all' ? classFilter : 'all');
    const candidates = students
      .filter((s) => initialClass === 'all' || s.kelas === initialClass)
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name, 'id'));
    setPickerClass(initialClass);
    setPickerStudentId(
      selectedStudent?.id && candidates.some((s) => s.id === selectedStudent.id)
        ? selectedStudent.id
        : candidates[0]?.id || '',
    );
    setSinglePickerOpen(true);
  };

  const handlePickerClassChange = (nextClass: string) => {
    setPickerClass(nextClass);
    const candidates = students
      .filter((s) => nextClass === 'all' || s.kelas === nextClass)
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name, 'id'));
    setPickerStudentId(candidates[0]?.id || '');
  };

  const handleApplySingleStudent = () => {
    if (!pickerStudentId) return;
    setSelectedStudentId(pickerStudentId);
    setSinglePickerOpen(false);
  };

  const handleResetSingleStudent = () => {
    setSelectedStudentId(null);
    setSinglePickerOpen(false);
  };

  const handleDownloadPdf = async (targetStudents: Student[] = filtered) => {
    if (targetStudents.length === 0 || downloadingPdf) return;
    setDownloadingPdf(true);
    try {
      await downloadIdCardsPdf({
        students: targetStudents,
        qrMap,
        barcodeMap,
        profile,
        orientation,
        codeDisplay,
      });
      flashNotice(
        'success',
        `File PDF ${targetStudents.length} Kartu ID ukuran standar ISO/IEC 7810 ID-1 (${isPortrait ? '53,98 × 85,60 mm' : '85,60 × 53,98 mm'}) berhasil diunduh.`,
      );
    } catch (err) {
      console.error('Gagal membuat PDF Kartu ID:', err);
      flashNotice('error', 'Gagal membuat file PDF. Coba gunakan tombol Cetak Printer (Browser).');
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handleBrowserPrint = (targetStudents: Student[] = filtered) => {
    if (targetStudents.length === 0) return;
    printIdCardsIsoId1({
      students: targetStudents,
      qrMap,
      barcodeMap,
      profile,
      orientation,
      codeDisplay,
    });
  };

  const handleDownloadWord = (targetStudents: Student[] = filtered) => {
    if (targetStudents.length === 0) {
      flashNotice('error', 'Belum ada siswa pada kelas yang dipilih untuk diunduh ke Word.');
      return;
    }
    exportIdCardsWord({
      students: targetStudents,
      qrMap,
      barcodeMap,
      profile,
      orientation,
      codeDisplay,
    });
    flashNotice(
      'success',
      `File Word (.doc) ${targetStudents.length} Kartu ID ukuran standar ISO/IEC 7810 ID-1 (${isPortrait ? '53,98 × 85,60 mm' : '85,60 × 53,98 mm'}) berhasil diunduh.`,
    );
  };

  const previewPages: Student[][] = [];
  for (let i = 0; i < activePreviewStudents.length; i += perPage) {
    previewPages.push(activePreviewStudents.slice(i, i + perPage));
  }

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0F172A] tracking-tight">Cetak Kartu Scanner Siswa Massal</h1>
          <p className="text-sm text-slate-500 mt-1">
            Ukuran standar <strong>ISO/IEC 7810 ID-1</strong> — 8,56 × 5,4 cm (85,60 × 53,98 mm). Unggah foto siswa, pilih orientasi, dan cetak atau unduh PDF / Word.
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
            onClick={handleOpenPrintPreview}
            className="px-4 py-2 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold flex items-center gap-1.5 shadow-sm cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-4 h-4" />
            <span>Cetak / PDF</span>
          </button>
          <button
            type="button"
            onClick={() => handleDownloadWord()}
            className="px-4 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <FileText className="w-4 h-4 text-[#2563EB]" />
            <span>Download Word</span>
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {notice && (
        <div
          className={`no-print flex items-center justify-between gap-3 px-4 py-3 rounded-2xl border text-xs sm:text-sm font-medium ${
            notice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{notice.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="opacity-70 hover:opacity-100 cursor-pointer"
            aria-label="Tutup pesan"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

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
              Potret (5,4×8,56 cm)
            </button>
            <button
              type="button"
              onClick={() => setOrientation('landscape')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                orientation === 'landscape' ? 'bg-white text-[#2563EB] shadow-sm' : 'text-slate-600'
              }`}
            >
              Lanskap (8,56×5,4 cm)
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
      {filtered.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-slate-200 py-14 text-center text-sm text-slate-400">
          Belum ada data siswa aktif pada kelas yang dipilih.
        </div>
      ) : (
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
                className="bg-white rounded-2xl overflow-hidden shadow-[0_12px_28px_-10px_rgba(15,23,42,0.12)] border border-slate-200/80 flex flex-col justify-between break-inside-avoid aspect-[5398/8560]"
              >
                {/* Colorful Futuristic Kop */}
                <div className="p-3.5 text-white text-center shrink-0" style={{ background: theme.headerBg }}>
                  <div className="flex items-center justify-center gap-2 mb-0.5">
                    {profile.logoUrl && (
                      <img src={profile.logoUrl} alt="Logo" className="w-6 h-6 object-contain bg-white rounded-md p-0.5" />
                    )}
                    <div className="text-xs font-bold tracking-wide uppercase truncate">{profile.name}</div>
                  </div>
                  <div className="text-[10px] opacity-90">Kartu Presensi Siswa · NPSN {profile.npsn}</div>
                </div>

                {/* Body */}
                <div className="p-3 flex-1 flex flex-col items-center justify-between text-center min-h-0">
                  <div className="relative group">
                    {s.photoUrl ? (
                      <img
                        src={s.photoUrl}
                        alt={s.name}
                        className="w-20 h-24 rounded-xl object-cover shadow-md border-2 border-white"
                      />
                    ) : (
                      <div
                        className="w-20 h-24 rounded-xl flex items-center justify-center font-bold text-xl shadow-inner"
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

                  <div className="w-full px-1">
                    <div className="text-sm font-bold text-[#0F172A] leading-snug truncate">{s.name}</div>
                    <div className="text-xs text-slate-500 font-mono mt-0.5 tabular-nums">
                      NIS {s.nis} · Kelas {s.kelas}
                    </div>
                  </div>

                  <div className="flex flex-col items-center gap-1.5 w-full">
                    {(codeDisplay === 'qr' || codeDisplay === 'both') && qr && (
                      <img
                        src={qr}
                        alt={`QR ${s.nis}`}
                        className={`${codeDisplay === 'qr' ? 'w-28 h-28' : 'w-22 h-22'} rounded-lg border border-slate-100 p-1 bg-white`}
                      />
                    )}
                    {(codeDisplay === 'barcode' || codeDisplay === 'both') && bar && (
                      <img src={bar} alt={`Barcode ${s.nis}`} className={`${codeDisplay === 'barcode' ? 'h-12' : 'h-9'} max-w-full object-contain`} />
                    )}
                  </div>
                </div>

                {/* Colorful Futuristic Footer */}
                <div className="px-3 py-2 text-[10px] text-white text-center font-medium truncate shrink-0" style={{ background: theme.footerBg }}>
                  {profile.phone ? `${profile.phone} · ` : ''}Dicetak {formatIndoDate()}
                </div>
              </div>
            ) : (
              <div
                key={s.id}
                className="bg-white rounded-2xl overflow-hidden shadow-[0_12px_28px_-10px_rgba(15,23,42,0.12)] border border-slate-200/80 flex flex-col justify-between break-inside-avoid aspect-[8560/5398]"
              >
                <div className="px-4 py-2.5 text-white flex items-center justify-between shrink-0" style={{ background: theme.headerBg }}>
                  <div className="flex items-center gap-2.5 min-w-0">
                    {profile.logoUrl && (
                      <img src={profile.logoUrl} alt="Logo" className="w-7 h-7 object-contain bg-white rounded-md p-0.5 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-bold uppercase tracking-wide truncate">{profile.name}</div>
                      <div className="text-[10px] opacity-90 truncate">Kartu Identitas &amp; Scanner Presensi Siswa</div>
                    </div>
                  </div>
                  <div className="text-[11px] font-bold shrink-0 ml-2">Kelas {s.kelas}</div>
                </div>

                <div className="p-4 flex-1 flex items-center gap-3.5 min-h-0">
                  <div className="relative shrink-0">
                    {s.photoUrl ? (
                      <img src={s.photoUrl} alt={s.name} className="w-20 h-24 rounded-xl object-cover border border-slate-200" />
                    ) : (
                      <div
                        className="w-20 h-24 rounded-xl flex items-center justify-center font-bold text-xl"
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
                    <div className="text-sm sm:text-base font-bold text-[#0F172A] truncate">{s.name}</div>
                    <div className="text-xs text-slate-600 font-mono mt-0.5 tabular-nums">NIS: {s.nis}</div>
                    <div className="text-xs text-slate-500 mt-0.5 truncate">Wali: {s.parentName}</div>
                    {(codeDisplay === 'barcode' || codeDisplay === 'both') && bar && (
                      <img src={bar} alt={`Barcode ${s.nis}`} className="h-9 mt-2 max-w-[180px] object-contain object-left" />
                    )}
                  </div>

                  {(codeDisplay === 'qr' || codeDisplay === 'both') && qr && (
                    <img src={qr} alt={`QR ${s.nis}`} className="w-20 h-20 rounded-lg border border-slate-100 p-1 shrink-0 bg-white" />
                  )}
                </div>

                <div className="px-4 py-1.5 text-[10px] text-white flex items-center justify-between font-medium shrink-0" style={{ background: theme.footerBg }}>
                  <span className="truncate">{profile.address}</span>
                  <span className="shrink-0 ml-2">NPSN {profile.npsn}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Print / PDF Preview Modal (Exact ISO/IEC 7810 ID-1) */}
      {previewOpen && (
        <div
          className="no-print fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
          onClick={closePreview}
        >
          <div
            className="w-full max-w-5xl max-h-[92vh] bg-[#E2E8F0] rounded-2xl shadow-2xl overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="bg-white border-b border-slate-200 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div>
                <h2 className="text-sm sm:text-base font-extrabold text-[#0F172A]">
                  Pratinjau Cetak Kartu ID — Standar ISO/IEC 7810 ID-1
                </h2>
                <p className="text-xs text-slate-500">
                  Ukuran fisik asli: <strong>{sizeLabel}</strong> · {activePreviewStudents.length} kartu ({previewPages.length} lembar A4)
                  {selectedStudent && (
                    <>
                      {' '}· Filter siswa: <strong className="text-[#2563EB]">{selectedStudent.name}</strong> (Kelas {selectedStudent.kelas})
                    </>
                  )}
                  {' '}· Pilih skala <strong>100% / Actual Size</strong> saat mencetak.
                </p>
              </div>
              <button
                type="button"
                onClick={closePreview}
                className="p-2 rounded-xl hover:bg-slate-100 text-slate-600 cursor-pointer"
                aria-label="Tutup pratinjau"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Quick Controls */}
            <div className="bg-slate-50 border-b border-slate-200 px-5 py-2.5 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 bg-slate-200/80 p-0.5 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setOrientation('portrait')}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                      orientation === 'portrait' ? 'bg-white text-[#2563EB] shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    Potret
                  </button>
                  <button
                    type="button"
                    onClick={() => setOrientation('landscape')}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                      orientation === 'landscape' ? 'bg-white text-[#2563EB] shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    Lanskap
                  </button>
                </div>
                <div className="flex items-center gap-1 bg-slate-200/80 p-0.5 rounded-lg">
                  {([
                    { id: 'both', label: '2D & 1D' },
                    { id: 'qr', label: 'QR 2D' },
                    { id: 'barcode', label: 'Barcode 1D' },
                  ] as const).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setCodeDisplay(m.id)}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                        codeDisplay === m.id ? 'bg-white text-[#2563EB] shadow-xs' : 'text-slate-600'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center">
                  <button
                    type="button"
                    onClick={handleOpenSinglePicker}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold border cursor-pointer transition-colors ${
                      selectedStudent
                        ? 'rounded-l-xl bg-[#EFF6FF] border-[#2563EB] text-[#1D4ED8] hover:bg-blue-100'
                        : 'rounded-xl bg-white border-slate-300 text-slate-800 hover:bg-slate-50'
                    }`}
                  >
                    <UserCheck className="w-3.5 h-3.5 text-[#2563EB]" />
                    <span className="max-w-[130px] truncate">
                      {selectedStudent ? selectedStudent.name : 'Cetak Persiswa'}
                    </span>
                  </button>
                  {selectedStudent && (
                    <button
                      type="button"
                      onClick={handleResetSingleStudent}
                      title="Tampilkan semua kartu siswa"
                      aria-label="Hapus filter cetak persiswa"
                      className="inline-flex items-center justify-center px-2 py-1.5 rounded-r-xl bg-[#EFF6FF] border border-l-0 border-[#2563EB] text-[#1D4ED8] hover:bg-blue-100 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => handleDownloadWord(activePreviewStudents)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-bold cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5 text-[#2563EB]" />
                  <span>Word (.doc)</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleDownloadPdf(activePreviewStudents)}
                  disabled={downloadingPdf}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold shadow-xs cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{downloadingPdf ? 'Membuat PDF…' : 'Download PDF (ID-1)'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleBrowserPrint(activePreviewStudents)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold shadow-xs cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Cetak Printer</span>
                </button>
              </div>
            </div>

            {/* Scrollable Exact-Scale A4 Sheet Preview */}
            <div className="overflow-auto p-5 space-y-6 flex-1">
              {previewPages.map((pageStudents, pageIdx) => (
                <div
                  key={pageIdx}
                  className="mx-auto bg-white shadow-lg rounded-md border border-slate-300 overflow-x-auto"
                  style={{ width: 'fit-content', minWidth: 'min(100%, 794px)', padding: '24px 20px' }}
                >
                  <div className="text-center mb-4">
                    <div className="text-xs font-extrabold text-[#0F172A] uppercase tracking-wide">
                      KARTU PRESENSI SISWA — {profile.name}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Lembar A4 #{pageIdx + 1} · {sizeLabel} · Garis putus-putus = panduan potong
                    </div>
                  </div>

                  <div
                    className={`grid justify-center mx-auto ${
                      isPortrait ? 'grid-cols-3 gap-[6mm]' : 'grid-cols-2 gap-y-[6mm] gap-x-[8mm]'
                    }`}
                  >
                    {pageStudents.map((s, idx) => {
                      const globalIdx = pageIdx * perPage + idx;
                      const theme = CARD_THEMES[(s.cardThemeIndex ?? globalIdx) % CARD_THEMES.length];
                      const qr = qrMap[s.id];
                      const bar = barcodeMap[s.id];

                      return isPortrait ? (
                        <div
                          key={s.id}
                          style={{ width: '53.98mm', height: '85.60mm' }}
                          className="border border-dashed border-slate-400 bg-white overflow-hidden flex flex-col shrink-0"
                        >
                          <div
                            className="px-2 py-1.5 text-white text-center flex flex-col justify-center shrink-0"
                            style={{ background: theme.headerBg, height: '14.5mm' }}
                          >
                            <div className="flex items-center justify-center gap-1">
                              {profile.logoUrl && (
                                <img src={profile.logoUrl} alt="Logo" className="w-[6mm] h-[6mm] bg-white rounded-sm p-[0.4mm] object-contain" />
                              )}
                              <span className="text-[6.8pt] font-extrabold uppercase truncate leading-tight">{profile.name}</span>
                            </div>
                            <span className="text-[4.8pt] opacity-90 truncate">Kartu Presensi Siswa · NPSN {profile.npsn}</span>
                          </div>
                          <div className="flex-1 flex flex-col items-center justify-between p-[2.2mm] text-center overflow-hidden">
                            {s.photoUrl ? (
                              <img src={s.photoUrl} alt={s.name} className="w-[18mm] h-[21mm] rounded-[1.5mm] object-cover border border-slate-200" />
                            ) : (
                              <div
                                className="w-[18mm] h-[21mm] rounded-[1.5mm] flex items-center justify-center font-extrabold text-[11pt]"
                                style={{ backgroundColor: theme.badgeBg, color: theme.badgeText }}
                              >
                                {getInitials(s.name)}
                              </div>
                            )}
                            <div className="w-full px-0.5">
                              <div className="text-[7.2pt] font-bold text-[#0F172A] truncate leading-tight">{s.name}</div>
                              <div className="text-[5.4pt] font-mono text-slate-600">NIS {s.nis} · Kelas {s.kelas}</div>
                            </div>
                            <div className="flex flex-col items-center gap-[1mm] w-full">
                              {(codeDisplay === 'qr' || codeDisplay === 'both') && qr && (
                                <img
                                  src={qr}
                                  alt="QR"
                                  className={codeDisplay === 'qr' ? 'w-[25mm] h-[25mm] object-contain' : 'w-[19mm] h-[19mm] object-contain'}
                                />
                              )}
                              {(codeDisplay === 'barcode' || codeDisplay === 'both') && bar && (
                                <img
                                  src={bar}
                                  alt="Barcode"
                                  className={codeDisplay === 'barcode' ? 'w-[45mm] h-[11mm] object-contain' : 'w-[41mm] h-[7.5mm] object-contain'}
                                />
                              )}
                            </div>
                          </div>
                          <div
                            className="text-white text-[4.6pt] flex items-center justify-center px-1.5 truncate shrink-0"
                            style={{ background: theme.footerBg, height: '6mm' }}
                          >
                            {[profile.phone, formatIndoDate()].filter(Boolean).join(' · ') || profile.address}
                          </div>
                        </div>
                      ) : (
                        <div
                          key={s.id}
                          style={{ width: '85.60mm', height: '53.98mm' }}
                          className="border border-dashed border-slate-400 bg-white overflow-hidden flex flex-col shrink-0"
                        >
                          <div
                            className="px-[3mm] text-white flex items-center justify-between gap-2 shrink-0"
                            style={{ background: theme.headerBg, height: '12.2mm' }}
                          >
                            <div className="flex items-center gap-[1.8mm] min-w-0">
                              {profile.logoUrl && (
                                <img src={profile.logoUrl} alt="Logo" className="w-[6.5mm] h-[6.5mm] bg-white rounded-sm p-[0.4mm] object-contain shrink-0" />
                              )}
                              <div className="min-w-0">
                                <div className="text-[6.8pt] font-extrabold uppercase truncate leading-tight">{profile.name}</div>
                                <div className="text-[4.8pt] opacity-90 truncate">Kartu Identitas &amp; Scanner Presensi Siswa</div>
                              </div>
                            </div>
                            <div className="text-[6.5pt] font-extrabold shrink-0">Kelas {s.kelas}</div>
                          </div>
                          <div className="flex-1 flex items-center gap-[2.8mm] px-[3mm] py-[2mm] overflow-hidden">
                            {s.photoUrl ? (
                              <img src={s.photoUrl} alt={s.name} className="w-[19mm] h-[23.5mm] rounded-[1.5mm] object-cover border border-slate-200 shrink-0" />
                            ) : (
                              <div
                                className="w-[19mm] h-[23.5mm] rounded-[1.5mm] flex items-center justify-center font-extrabold text-[11pt] shrink-0"
                                style={{ backgroundColor: theme.badgeBg, color: theme.badgeText }}
                              >
                                {getInitials(s.name)}
                              </div>
                            )}
                            <div className="flex-1 min-w-0">
                              <div className="text-[7.6pt] font-extrabold text-[#0F172A] truncate leading-tight">{s.name}</div>
                              <div className="text-[5.8pt] font-mono text-slate-600 mt-[0.6mm]">NIS: {s.nis}</div>
                              <div className="text-[5.2pt] text-slate-500 truncate mt-[0.4mm]">Wali: {s.parentName || '-'}</div>
                              {(codeDisplay === 'barcode' || codeDisplay === 'both') && bar && (
                                <img
                                  src={bar}
                                  alt="Barcode"
                                  className={`${codeDisplay === 'barcode' ? 'w-[46mm] h-[11mm]' : 'w-[33mm] h-[8.5mm]'} object-contain object-left mt-[1.5mm]`}
                                />
                              )}
                            </div>
                            {(codeDisplay === 'qr' || codeDisplay === 'both') && qr && (
                              <img
                                src={qr}
                                alt="QR"
                                className="w-[20.5mm] h-[20.5mm] object-contain border border-slate-200 rounded-[1mm] p-[0.6mm] bg-white shrink-0"
                              />
                            )}
                          </div>
                          <div
                            className="px-[3mm] text-white text-[4.8pt] flex items-center justify-between gap-2 shrink-0"
                            style={{ background: theme.footerBg, height: '5.4mm' }}
                          >
                            <span className="truncate">{profile.address}</span>
                            <span className="shrink-0">NPSN {profile.npsn}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Popup Cetak Persiswa (Pilih Kelas & Nama Siswa) */}
      {singlePickerOpen && (
        <div
          className="no-print fixed inset-0 z-[60] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setSinglePickerOpen(false)}
        >
          <div
            className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm sm:text-base font-extrabold text-[#0F172A] flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-[#2563EB]" />
                  <span>Cetak Persiswa</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Pilih kelas dan nama siswa untuk mencetak Kartu ID yang dipilih saja.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSinglePickerOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
                aria-label="Tutup popup cetak persiswa"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Pilih Kelas
                </label>
                <select
                  value={pickerClass}
                  onChange={(e) => handlePickerClassChange(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-[#F8FAFC] border border-slate-300 focus:border-[#2563EB] focus:ring-2 focus:ring-blue-100 outline-none text-xs sm:text-sm font-semibold text-slate-800"
                >
                  <option value="all">Semua Kelas ({students.length} Siswa)</option>
                  {availableClasses.map((k) => {
                    const count = students.filter((s) => s.kelas === k).length;
                    return (
                      <option key={k} value={k}>
                        Kelas {k} ({count} Siswa)
                      </option>
                    );
                  })}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Nama Siswa
                </label>
                <select
                  value={pickerStudentId}
                  onChange={(e) => setPickerStudentId(e.target.value)}
                  disabled={pickerClassStudents.length === 0}
                  className="w-full px-3 py-2.5 rounded-xl bg-[#F8FAFC] border border-slate-300 focus:border-[#2563EB] focus:ring-2 focus:ring-blue-100 outline-none text-xs sm:text-sm font-semibold text-slate-800 disabled:opacity-60"
                >
                  {pickerClassStudents.length === 0 ? (
                    <option value="">Belum ada siswa pada kelas ini</option>
                  ) : (
                    pickerClassStudents.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} — NIS {s.nis} (Kelas {s.kelas})
                      </option>
                    ))
                  )}
                </select>
              </div>

              {pickerChosenStudent && (
                <div className="p-3 rounded-xl bg-[#EFF6FF] border border-blue-100 flex items-center gap-3">
                  {pickerChosenStudent.photoUrl ? (
                    <img
                      src={pickerChosenStudent.photoUrl}
                      alt={pickerChosenStudent.name}
                      className="w-10 h-12 rounded-lg object-cover border border-white shadow-xs shrink-0"
                    />
                  ) : (
                    <div className="w-10 h-12 rounded-lg bg-[#2563EB] text-white flex items-center justify-center font-bold text-xs shrink-0">
                      {getInitials(pickerChosenStudent.name)}
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="text-xs sm:text-sm font-bold text-[#0F172A] truncate">
                      {pickerChosenStudent.name}
                    </div>
                    <div className="text-[11px] font-mono text-slate-600">
                      NIS {pickerChosenStudent.nis} · Kelas {pickerChosenStudent.kelas}
                    </div>
                    {pickerChosenStudent.parentName && (
                      <div className="text-[11px] text-slate-500 truncate">
                        Wali: {pickerChosenStudent.parentName}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div>
                {selectedStudent && (
                  <button
                    type="button"
                    onClick={handleResetSingleStudent}
                    className="px-3 py-1.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer"
                  >
                    Tampilkan Semua
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSinglePickerOpen(false)}
                  className="px-3.5 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handleApplySingleStudent}
                  disabled={!pickerStudentId}
                  className="px-4 py-2 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 text-white text-xs font-bold shadow-xs cursor-pointer inline-flex items-center gap-1.5"
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>Tampilkan Kartu</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
