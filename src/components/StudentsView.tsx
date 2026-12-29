import React, { useMemo, useState } from 'react';
import {
  ArrowUpCircle,
  Ban,
  Check,
  GraduationCap,
  LogOut,
  Pencil,
  Plus,
  QrCode,
  RotateCcw,
  Save,
  Send,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { CLASS_LIST, CodeMode, Student } from '../types';
import { formatLocalDate, getInitials, normalizeNis } from '../data/seedData';
import { generateBarcodeDataUrl, generateQrDataUrl } from '../utils/codeUtils';

interface StudentsViewProps {
  students: Student[];
  onSaveStudent: (student: Student) => void;
  onDeleteStudent: (id: string) => void;
  onBulkAddStudents: (students: Student[]) => void;
  onBulkUpdateTelegram: (entries: { nis: string; chatId: string }[]) => number;
  onGraduateClass: (kelas: string) => number;
  onGraduateStudent: (studentId: string) => void;
  onGraduateStudents: (studentIds: string[]) => number;
  onCancelGraduateClass: (kelas: string) => number;
  onDeleteByClass: (kelas: string, onlyAlumni: boolean) => number;
  onPromoteStudents: (studentIds: string[]) => { promoted: number; graduated: number };
  onRetainStudents: (studentIds: string[]) => number;
  onSaveParentAccounts: () => { ok: boolean; count: number; message: string };
}

const ALUMNI_CLASSES = ['6', '9', '12'] as const;

export const StudentsView: React.FC<StudentsViewProps> = ({
  students,
  onSaveStudent,
  onDeleteStudent,
  onBulkAddStudents,
  onBulkUpdateTelegram,
  onGraduateClass,
  onGraduateStudent,
  onGraduateStudents,
  onCancelGraduateClass,
  onDeleteByClass,
  onPromoteStudents,
  onRetainStudents,
  onSaveParentAccounts,
}) => {
  const [tab, setTab] = useState<'list' | 'bulk-student' | 'bulk-telegram' | 'alumni'>('list');
  const [classFilter, setClassFilter] = useState<string>('all');
  const [alumniClassFilter, setAlumniClassFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<Student | null>(null);
  const [showForm, setShowForm] = useState(false);

  // Alumni graduation popup state
  const [showAlumniPopup, setShowAlumniPopup] = useState(false);
  const [selectedAlumniClass, setSelectedAlumniClass] = useState<(typeof ALUMNI_CLASSES)[number]>('6');
  const [confirmDeleteClass, setConfirmDeleteClass] = useState(false);
  const [confirmCancelClass, setConfirmCancelClass] = useState(false);

  // Naik Kelas popup state
  const [showPromotePopup, setShowPromotePopup] = useState(false);
  const [selectedPromoteClass, setSelectedPromoteClass] = useState<string>('1');
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [promoteNotice, setPromoteNotice] = useState('');

  // Single form state
  const [nis, setNis] = useState('');
  const [name, setName] = useState('');
  const [kelas, setKelas] = useState('1');
  const [gender, setGender] = useState<'L' | 'P'>('L');
  const [parentName, setParentName] = useState('');
  const [telegramChatId, setTelegramChatId] = useState('');
  const [codeMode, setCodeMode] = useState<CodeMode>('both');
  const [photoUrl, setPhotoUrl] = useState('');
  const [formError, setFormError] = useState('');

  // Bulk inputs (empty by default — admin inputs real data directly)
  const [bulkStudentsText, setBulkStudentsText] = useState('');
  const [bulkTelegramText, setBulkTelegramText] = useState('');
  const [feedback, setFeedback] = useState('');
  const [parentSaveNotice, setParentSaveNotice] = useState<{ ok: boolean; text: string } | null>(null);

  // QR/Barcode preview modal
  const [previewStudent, setPreviewStudent] = useState<Student | null>(null);
  const [previewQr, setPreviewQr] = useState('');
  const [previewBar, setPreviewBar] = useState('');

  const activeStudents = useMemo(
    () => students.filter((s) => s.status !== 'alumni'),
    [students],
  );
  const alumniStudents = useMemo(
    () => students.filter((s) => s.status === 'alumni'),
    [students],
  );

  const openAddForm = () => {
    setEditing(null);
    setNis('');
    setName('');
    setKelas('1');
    setGender('L');
    setParentName('');
    setTelegramChatId('');
    setCodeMode('both');
    setPhotoUrl('');
    setFormError('');
    setShowForm(true);
  };

  const openEditForm = (s: Student) => {
    setEditing(s);
    setNis(s.nis);
    setName(s.name);
    setKelas(s.kelas);
    setGender(s.gender);
    setParentName(s.parentName);
    setTelegramChatId(s.telegramChatId);
    setCodeMode(s.codeMode);
    setPhotoUrl(s.photoUrl || '');
    setFormError('');
    setShowForm(true);
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setPhotoUrl(String(reader.result || ''));
    reader.readAsDataURL(file);
  };

  const handleSubmitSingle = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const cleanNis = normalizeNis(nis);
    const cleanName = name.trim();
    if (!cleanNis || !cleanName) {
      setFormError('NIS dan Nama Lengkap siswa wajib diisi.');
      return;
    }
    const isDuplicate = students.some(
      (s) => s.id !== editing?.id && normalizeNis(s.nis).toLowerCase() === cleanNis.toLowerCase(),
    );
    if (isDuplicate) {
      setFormError(`NIS "${cleanNis}" sudah dipakai oleh siswa lain. Gunakan NIS yang unik.`);
      return;
    }
    const record: Student = {
      id: editing?.id || `stu-${Date.now()}`,
      nis: cleanNis,
      name: cleanName,
      kelas,
      gender,
      parentName: parentName.trim() || 'Orang Tua/Wali',
      telegramChatId: telegramChatId.trim(),
      codeMode,
      photoUrl: photoUrl || undefined,
      cardThemeIndex: editing?.cardThemeIndex ?? Math.floor(Math.random() * 6),
      createdAt: editing?.createdAt || formatLocalDate(),
      status: editing?.status || 'aktif',
      graduatedAt: editing?.graduatedAt,
      graduatedFromClass: editing?.graduatedFromClass,
    };
    onSaveStudent(record);
    setShowForm(false);
    setFeedback(`Data siswa ${record.name} tersimpan. Akun orang tua (Username & Password: ${record.nis}) langsung aktif untuk login.`);
  };

  const handleBulkStudentImport = () => {
    const lines = bulkStudentsText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) {
      setFeedback('Isi data siswa terlebih dahulu sebelum melakukan impor massal.');
      return;
    }
    const created: Student[] = [];
    lines.forEach((line, i) => {
      const parts = line.split(/[,\t;]/).map((p) => p.trim());
      const cleanNis = normalizeNis(parts[0] || '');
      const cleanName = (parts[1] || '').trim();
      if (parts.length < 2 || !cleanNis || !cleanName) return;
      const rawMode = (parts[6] || 'both').toLowerCase();
      const mode: CodeMode =
        rawMode === 'qr' || rawMode === '2d'
          ? 'qr'
          : rawMode === 'barcode' || rawMode === '1d'
          ? 'barcode'
          : 'both';
      created.push({
        id: `stu-bulk-${Date.now()}-${i}`,
        nis: cleanNis,
        name: cleanName,
        kelas: CLASS_LIST.includes(parts[2] as (typeof CLASS_LIST)[number]) ? parts[2] : '1',
        gender: parts[3]?.toUpperCase() === 'P' ? 'P' : 'L',
        parentName: parts[4] || 'Orang Tua/Wali',
        telegramChatId: parts[5] || '',
        codeMode: mode,
        cardThemeIndex: i % 6,
        createdAt: formatLocalDate(),
        status: 'aktif',
      });
    });
    if (created.length > 0) {
      onBulkAddStudents(created);
      setBulkStudentsText('');
      setFeedback(
        `${created.length} siswa berhasil diimpor beserta kode QR 2D / Barcode 1D otomatis. Seluruh akun orang tua (Username & Password = NIS) langsung aktif untuk login.`,
      );
      setTab('list');
    } else {
      setFeedback('Format baris belum sesuai. Gunakan: NIS, Nama Lengkap, Kelas (1-12), L/P, Nama Ortu, ChatID Telegram, Mode');
    }
  };

  const handleBulkTelegramImport = () => {
    const lines = bulkTelegramText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) {
      setFeedback('Isi daftar NIS dan Chat ID Telegram terlebih dahulu.');
      return;
    }
    const entries = lines
      .map((line) => {
        const [n, c] = line.split(/[,\t;]/).map((p) => p.trim());
        return { nis: normalizeNis(n || ''), chatId: c || '' };
      })
      .filter((e) => e.nis && e.chatId);
    const updatedCount = onBulkUpdateTelegram(entries);
    if (updatedCount > 0) {
      setBulkTelegramText('');
    }
    setFeedback(`${updatedCount} nomor/ID bot Telegram orang tua berhasil diperbarui.`);
  };

  const handleSaveParentAccountsClick = () => {
    const result = onSaveParentAccounts();
    setParentSaveNotice({ ok: result.ok, text: result.message });
    if (result.ok) {
      setFeedback(result.message);
    }
  };

  const openCodePreview = async (s: Student) => {
    setPreviewStudent(s);
    setPreviewQr(await generateQrDataUrl(s.nis));
    setPreviewBar(generateBarcodeDataUrl(s.nis));
  };

  const handleOpenAlumniTab = () => {
    setTab('alumni');
    setConfirmDeleteClass(false);
    setConfirmCancelClass(false);
    setShowAlumniPopup(true);
  };

  const handleGraduateAction = () => {
    const count = onGraduateClass(selectedAlumniClass);
    setShowAlumniPopup(false);
    setConfirmDeleteClass(false);
    setConfirmCancelClass(false);
    if (count > 0) {
      setFeedback(
        `${count} siswa Kelas ${selectedAlumniClass} berhasil dipindahkan ke Alumni (Lulus/Keluar) dan otomatis tidak dapat login kembali.`,
      );
      setAlumniClassFilter(selectedAlumniClass);
    } else {
      setFeedback(`Tidak ada siswa aktif tersisa di Kelas ${selectedAlumniClass}.`);
    }
  };

  const handleCancelClick = () => {
    if (selectedAlumniCount > 0) {
      setConfirmDeleteClass(false);
      setConfirmCancelClass(true);
    } else {
      setShowAlumniPopup(false);
      setConfirmDeleteClass(false);
      setConfirmCancelClass(false);
    }
  };

  const handleConfirmRestoreAlumni = () => {
    const restored = onCancelGraduateClass(selectedAlumniClass);
    setShowAlumniPopup(false);
    setConfirmDeleteClass(false);
    setConfirmCancelClass(false);
    if (restored > 0) {
      setFeedback(
        `${restored} alumni Kelas ${selectedAlumniClass} berhasil dibatalkan kelulusannya dan aktif kembali untuk login.`,
      );
      setTab('list');
      setClassFilter(selectedAlumniClass);
    }
  };

  const handleDeleteClassAction = () => {
    const activeCount = activeStudents.filter((s) => s.kelas === selectedAlumniClass).length;
    const onlyAlumni = activeCount === 0;
    const removed = onDeleteByClass(selectedAlumniClass, onlyAlumni);
    setShowAlumniPopup(false);
    setConfirmDeleteClass(false);
    setConfirmCancelClass(false);
    if (removed > 0) {
      setFeedback(
        `${removed} data siswa Kelas ${selectedAlumniClass}${onlyAlumni ? ' (Alumni)' : ''} berhasil dihapus permanen.`,
      );
    } else {
      setFeedback(`Tidak ada data siswa Kelas ${selectedAlumniClass} untuk dihapus.`);
    }
  };

  const filtered = activeStudents.filter((s) => {
    if (classFilter !== 'all' && s.kelas !== classFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (
        s.name.toLowerCase().includes(q) ||
        s.nis.toLowerCase().includes(q) ||
        s.telegramChatId.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const filteredAlumni = alumniStudents.filter((s) => {
    const origin = s.graduatedFromClass || s.kelas;
    if (alumniClassFilter !== 'all' && origin !== alumniClassFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (
        s.name.toLowerCase().includes(q) ||
        s.nis.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const selectedActiveCount = activeStudents.filter((s) => s.kelas === selectedAlumniClass).length;
  const selectedAlumniCount = alumniStudents.filter(
    (s) => (s.graduatedFromClass || s.kelas) === selectedAlumniClass,
  ).length;

  const promoteClassStudents = useMemo(
    () => activeStudents.filter((s) => s.kelas === selectedPromoteClass),
    [activeStudents, selectedPromoteClass],
  );
  const allPromoteChecked =
    promoteClassStudents.length > 0 &&
    promoteClassStudents.every((s) => selectedStudentIds.includes(s.id));

  const openPromoteModal = () => {
    setPromoteNotice('');
    const initialClass =
      classFilter !== 'all'
        ? classFilter
        : CLASS_LIST.find((k) => activeStudents.some((s) => s.kelas === k)) || '1';
    setSelectedPromoteClass(initialClass);
    setSelectedStudentIds(
      activeStudents.filter((s) => s.kelas === initialClass).map((s) => s.id),
    );
    setShowPromotePopup(true);
  };

  const handleSelectPromoteClass = (k: string) => {
    setSelectedPromoteClass(k);
    setPromoteNotice('');
    setSelectedStudentIds(activeStudents.filter((s) => s.kelas === k).map((s) => s.id));
  };

  const togglePromoteStudent = (id: string) => {
    setSelectedStudentIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const toggleAllPromoteStudents = () => {
    if (allPromoteChecked) {
      setSelectedStudentIds([]);
    } else {
      setSelectedStudentIds(promoteClassStudents.map((s) => s.id));
    }
  };

  const handleBulkPromote = () => {
    if (selectedStudentIds.length === 0) return;
    const { promoted, graduated } = onPromoteStudents(selectedStudentIds);
    const nextClass = Number(selectedPromoteClass) >= 12 ? 'Alumni' : `Kelas ${Number(selectedPromoteClass) + 1}`;
    const msg =
      graduated > 0
        ? `${graduated} siswa Kelas 12 berhasil lulus/naik ke Alumni.`
        : `${promoted} siswa Kelas ${selectedPromoteClass} berhasil naik ke ${nextClass}.`;
    setPromoteNotice(msg);
    setFeedback(msg);
    setSelectedStudentIds([]);
  };

  const handleBulkRetain = () => {
    if (selectedStudentIds.length === 0) return;
    const count = onRetainStudents(selectedStudentIds);
    const msg = `${count} siswa Kelas ${selectedPromoteClass} ditandai Tidak Naik Kelas (tetap di Kelas ${selectedPromoteClass}).`;
    setPromoteNotice(msg);
    setFeedback(msg);
    setSelectedStudentIds([]);
  };

  const handleSinglePromote = (s: Student) => {
    const { graduated } = onPromoteStudents([s.id]);
    const nextLabel = graduated > 0 ? 'Alumni (Lulus)' : `Kelas ${Number(s.kelas) + 1}`;
    const msg = `${s.name} berhasil naik ke ${nextLabel}.`;
    setPromoteNotice(msg);
    setFeedback(msg);
    setSelectedStudentIds((prev) => prev.filter((id) => id !== s.id));
  };

  const handleSingleRetain = (s: Student) => {
    onRetainStudents([s.id]);
    const msg = `${s.name} ditandai Tidak Naik Kelas (tetap di Kelas ${s.kelas}).`;
    setPromoteNotice(msg);
    setFeedback(msg);
    setSelectedStudentIds((prev) => prev.filter((id) => id !== s.id));
  };

  const handleBulkAlumniFromPromote = () => {
    if (selectedStudentIds.length === 0) return;
    const count = onGraduateStudents(selectedStudentIds);
    const msg = `${count} siswa Kelas ${selectedPromoteClass} berhasil dipindahkan ke Alumni (Lulus/Keluar) dan otomatis tidak dapat login kembali.`;
    setPromoteNotice(msg);
    setFeedback(msg);
    setSelectedStudentIds([]);
  };

  const handleSingleAlumniFromPromote = (s: Student) => {
    onGraduateStudents([s.id]);
    const msg = `${s.name} (Kelas ${s.kelas}) berhasil dipindahkan ke Alumni (Lulus/Keluar) dan tidak dapat login kembali.`;
    setPromoteNotice(msg);
    setFeedback(msg);
    setSelectedStudentIds((prev) => prev.filter((id) => id !== s.id));
  };

  const isAlumniEligibleClass = ALUMNI_CLASSES.includes(
    selectedPromoteClass as (typeof ALUMNI_CLASSES)[number],
  );
  const nextPromoteClassLabel =
    Number(selectedPromoteClass) < 12 ? `Kelas ${Number(selectedPromoteClass) + 1}` : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0F172A] tracking-tight">Siswa & Telegram Massal</h1>
          <p className="text-sm text-slate-500 mt-1">
            Kelola data siswa Kelas 1–12, impor massal dengan QR 2D / Barcode 1D otomatis, Chat ID Telegram orang tua, dan kelulusan Alumni.
          </p>
        </div>
        <button
          type="button"
          onClick={openAddForm}
          className="px-4 py-2.5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold flex items-center gap-2 shadow-sm cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>Tambah Siswa</span>
        </button>
      </div>

      {feedback && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800 flex items-center justify-between">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback('')} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Sub Tabs — Alumni placed right to the right of No. Telegram Massal matching screenshot */}
      <div className="inline-flex flex-wrap items-center gap-1 bg-white p-1.5 rounded-2xl shadow-sm border border-slate-100">
        {([
          { id: 'list', label: 'Daftar Siswa' },
          { id: 'bulk-student', label: 'Impor Siswa Massal' },
          { id: 'bulk-telegram', label: 'No. Telegram Massal' },
        ] as const).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-4 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              tab === t.id ? 'bg-[#2563EB] text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {t.label}
          </button>
        ))}
        <button
          type="button"
          onClick={openPromoteModal}
          className={`px-4 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer flex items-center gap-1.5 ${
            showPromotePopup
              ? 'bg-emerald-600 text-white'
              : 'text-emerald-700 hover:bg-emerald-50'
          }`}
        >
          <ArrowUpCircle className="w-3.5 h-3.5" />
          <span>Naik Kelas</span>
        </button>
        <button
          type="button"
          onClick={handleOpenAlumniTab}
          className={`px-4 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer flex items-center gap-1.5 ${
            tab === 'alumni' ? 'bg-[#2563EB] text-white' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <GraduationCap className="w-3.5 h-3.5" />
          <span>Alumni</span>
        </button>
      </div>

      {tab === 'list' && (
        <div className="bg-white rounded-3xl p-6 shadow-[0_8px_24px_-10px_rgba(15,23,42,0.08)]">
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 mb-4">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama, NIS, atau Chat ID Telegram..."
              className="px-4 py-2 rounded-xl bg-[#F8FAFC] border border-slate-200 text-sm w-full xl:w-72 shrink-0 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
            <div className="flex items-center gap-1 bg-[#F1F5F9] p-1 rounded-xl overflow-x-auto max-w-full">
              <button
                type="button"
                onClick={() => setClassFilter('all')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                  classFilter === 'all' ? 'bg-white text-[#2563EB] shadow-sm' : 'text-slate-600'
                }`}
              >
                Semua
              </button>
              {CLASS_LIST.map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setClassFilter(k)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                    classFilter === k ? 'bg-white text-[#2563EB] shadow-sm' : 'text-slate-600'
                  }`}
                >
                  Kls {k}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                  <th className="py-3 pr-3">Siswa</th>
                  <th className="py-3 px-3">NIS</th>
                  <th className="py-3 px-3">Kelas</th>
                  <th className="py-3 px-3">Orang Tua</th>
                  <th className="py-3 px-3">ID Telegram</th>
                  <th className="py-3 px-3">Mode Kode</th>
                  <th className="py-3 pl-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-400 text-sm">
                      Belum ada siswa aktif pada kelas ini.
                    </td>
                  </tr>
                ) : (
                  filtered.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 pr-3">
                        <div className="flex items-center gap-3">
                          {s.photoUrl ? (
                            <img src={s.photoUrl} alt={s.name} className="w-9 h-9 rounded-full object-cover shrink-0" />
                          ) : (
                            <div className="w-9 h-9 rounded-full bg-[#EEF2FF] text-[#2563EB] font-bold text-xs flex items-center justify-center shrink-0">
                              {getInitials(s.name)}
                            </div>
                          )}
                          <span className="font-semibold text-[#0F172A]">{s.name}</span>
                        </div>
                      </td>
                      <td className="py-3 px-3 font-mono text-xs text-slate-700 tabular-nums">{s.nis}</td>
                      <td className="py-3 px-3 text-slate-700 whitespace-nowrap">Kelas {s.kelas}</td>
                      <td className="py-3 px-3 text-slate-600">{s.parentName}</td>
                      <td className="py-3 px-3 font-mono text-xs text-sky-700 tabular-nums">
                        {s.telegramChatId || '-'}
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-600 font-medium whitespace-nowrap">
                        {s.codeMode === 'both' ? 'QR 2D & 1D' : s.codeMode === 'qr' ? 'QR 2D' : 'Barcode 1D'}
                      </td>
                      <td className="py-3 pl-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void openCodePreview(s)}
                            className="p-2 rounded-lg text-[#2563EB] hover:bg-blue-50 cursor-pointer"
                            title="Lihat QR & Barcode"
                          >
                            <QrCode className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditForm(s)}
                            className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
                            title="Edit"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onGraduateStudent(s.id);
                              setFeedback(`${s.name} dipindahkan ke Alumni (Lulus/Keluar) dan tidak dapat login kembali.`);
                            }}
                            className="p-2 rounded-lg text-amber-600 hover:bg-amber-50 cursor-pointer"
                            title="Keluar / Pindah ke Alumni"
                          >
                            <LogOut className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteStudent(s.id)}
                            className="p-2 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                            title="Hapus"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="mt-5 pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div
              className={`text-xs ${
                parentSaveNotice
                  ? parentSaveNotice.ok
                    ? 'text-emerald-700 font-semibold'
                    : 'text-rose-600 font-semibold'
                  : 'text-slate-500'
              }`}
            >
              {parentSaveNotice
                ? parentSaveNotice.text
                : `Total ${activeStudents.length} akun orang tua aktif (Username & Password = NIS siswa).`}
            </div>
            <button
              type="button"
              onClick={handleSaveParentAccountsClick}
              className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white text-sm font-semibold flex items-center justify-center gap-2 shadow-sm cursor-pointer whitespace-nowrap self-end sm:self-auto"
            >
              <Save className="w-4 h-4" />
              <span>Simpan Akun</span>
            </button>
          </div>
        </div>
      )}

      {tab === 'bulk-student' && (
        <div className="bg-white rounded-3xl p-6 shadow-[0_8px_24px_-10px_rgba(15,23,42,0.08)] space-y-4">
          <div>
            <h2 className="text-lg font-bold text-[#0F172A]">Impor Data Siswa Massal (Otomatis QR & Barcode)</h2>
            <p className="text-xs text-slate-500 mt-1">
              Tempel satu siswa per baris dengan format: <span className="font-mono text-slate-700">NIS, Nama Lengkap, Kelas (1-12), L/P, Nama Ortu, ChatID Telegram, Mode (qr/barcode/both)</span>
            </p>
          </div>
          <textarea
            rows={7}
            value={bulkStudentsText}
            onChange={(e) => setBulkStudentsText(e.target.value)}
            placeholder="Tempel data siswa (satu baris per siswa): NIS, Nama Lengkap, Kelas (1-12), L/P, Nama Ortu, ChatID Telegram, both"
            className="w-full p-4 rounded-2xl bg-[#F8FAFC] border border-slate-200 font-mono text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          />
          <button
            type="button"
            onClick={handleBulkStudentImport}
            className="px-5 py-2.5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold flex items-center gap-2 cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            <span>Impor & Buat Kode Otomatis</span>
          </button>
        </div>
      )}

      {tab === 'bulk-telegram' && (
        <div className="bg-white rounded-3xl p-6 shadow-[0_8px_24px_-10px_rgba(15,23,42,0.08)] space-y-4">
          <div>
            <h2 className="text-lg font-bold text-[#0F172A]">Input No. Bot / Chat ID Telegram Orang Tua Massal</h2>
            <p className="text-xs text-slate-500 mt-1">
              Tempel satu pasangan per baris dengan format: <span className="font-mono text-slate-700">NIS, ChatID_Telegram_Ortu</span>
            </p>
          </div>
          <textarea
            rows={7}
            value={bulkTelegramText}
            onChange={(e) => setBulkTelegramText(e.target.value)}
            placeholder="Tempel daftar (satu baris per siswa): NIS, ChatID_Telegram_Ortu"
            className="w-full p-4 rounded-2xl bg-[#F8FAFC] border border-slate-200 font-mono text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          />
          <button
            type="button"
            onClick={handleBulkTelegramImport}
            className="px-5 py-2.5 rounded-xl bg-[#0EA5E9] hover:bg-[#0284C7] text-white text-sm font-semibold flex items-center gap-2 cursor-pointer"
          >
            <Send className="w-4 h-4" />
            <span>Simpan Pembaruan Telegram</span>
          </button>
        </div>
      )}

      {tab === 'alumni' && (
        <div className="bg-white rounded-3xl p-6 shadow-[0_8px_24px_-10px_rgba(15,23,42,0.08)] space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-[#0F172A]">Data Alumni (Lulus / Keluar)</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Siswa pada daftar alumni otomatis dinonaktifkan akses loginnya.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setConfirmDeleteClass(false);
                setConfirmCancelClass(false);
                setShowAlumniPopup(true);
              }}
              className="px-4 py-2 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <GraduationCap className="w-4 h-4" />
              <span>Kelola Alumni (Kls 6 / 9 / 12)</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama atau NIS alumni..."
              className="px-4 py-2 rounded-xl bg-[#F8FAFC] border border-slate-200 text-sm w-full sm:w-72"
            />
            <div className="flex items-center gap-1 bg-[#F1F5F9] p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setAlumniClassFilter('all')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  alumniClassFilter === 'all' ? 'bg-white text-[#2563EB] shadow-sm' : 'text-slate-600'
                }`}
              >
                Semua Alumni
              </button>
              {ALUMNI_CLASSES.map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setAlumniClassFilter(k)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                    alumniClassFilter === k ? 'bg-white text-[#2563EB] shadow-sm' : 'text-slate-600'
                  }`}
                >
                  Kls {k}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                  <th className="py-3 pr-3">Nama Alumni</th>
                  <th className="py-3 px-3">NIS</th>
                  <th className="py-3 px-3">Asal Kelas</th>
                  <th className="py-3 px-3">Tanggal Lulus</th>
                  <th className="py-3 px-3">Status Akses</th>
                  <th className="py-3 pl-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredAlumni.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-slate-400 text-sm">
                      Belum ada siswa yang diluluskan/dikeluarkan. Klik &ldquo;Kelola Alumni (Kls 6 / 9 / 12)&rdquo; untuk memproses.
                    </td>
                  </tr>
                ) : (
                  filteredAlumni.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/70">
                      <td className="py-3 pr-3 font-semibold text-[#0F172A]">{s.name}</td>
                      <td className="py-3 px-3 font-mono text-xs text-slate-700 tabular-nums">{s.nis}</td>
                      <td className="py-3 px-3 text-slate-600">Kelas {s.graduatedFromClass || s.kelas}</td>
                      <td className="py-3 px-3 font-mono text-xs text-slate-500">{s.graduatedAt || '-'}</td>
                      <td className="py-3 px-3 text-xs font-semibold text-rose-600">Tidak Bisa Login</td>
                      <td className="py-3 pl-3 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteStudent(s.id);
                            setFeedback(`Data alumni ${s.name} berhasil dihapus.`);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Hapus</span>
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Popup Naik Kelas / Tidak Naik Kelas (Massal per kelas atau per siswa) */}
      {showPromotePopup && (
        <div className="fixed inset-0 bg-slate-900/45 backdrop-blur-[2px] z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-2xl max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-3 p-6 pb-4 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                  <ArrowUpCircle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-[#0F172A]">Kenaikan Kelas Siswa</h3>
                  <p className="text-xs text-slate-500">
                    Pilih kelas, centang siswa, lalu proses <strong>Naik Kelas</strong> atau <strong>Tidak Naik Kelas</strong> secara massal maupun per siswa.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowPromotePopup(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer shrink-0"
                aria-label="Tutup popup naik kelas"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 pt-4 overflow-y-auto space-y-4 flex-1">
              {/* Pilihan Kelas 1 - 12 */}
              <div>
                <div className="text-xs font-semibold text-slate-600 mb-2">Pilih Kelas Asal:</div>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                  {CLASS_LIST.map((k) => {
                    const active = selectedPromoteClass === k;
                    const count = activeStudents.filter((s) => s.kelas === k).length;
                    return (
                      <button
                        key={k}
                        type="button"
                        onClick={() => handleSelectPromoteClass(k)}
                        className={`py-2 px-2 rounded-xl border text-center transition-all cursor-pointer ${
                          active
                            ? 'bg-[#2563EB] border-[#2563EB] text-white shadow-sm'
                            : 'bg-[#F8FAFC] border-slate-200 text-[#0F172A] hover:bg-blue-50 hover:border-blue-300'
                        }`}
                      >
                        <div className="text-xs font-bold">Kelas {k}</div>
                        <div className={`text-[10px] tabular-nums ${active ? 'text-blue-100' : 'text-slate-500'}`}>
                          {count} siswa
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {promoteNotice && (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800 flex items-center justify-between gap-2">
                  <span>{promoteNotice}</span>
                  <button type="button" onClick={() => setPromoteNotice('')} className="cursor-pointer">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Daftar Siswa dengan checkbox di sebelah kiri */}
              <div className="rounded-2xl border border-slate-200 overflow-hidden">
                <div className="bg-[#F8FAFC] px-4 py-2.5 border-b border-slate-200 flex items-center justify-between gap-2">
                  <label className="flex items-center gap-2.5 text-xs font-bold text-slate-700 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={allPromoteChecked}
                      onChange={toggleAllPromoteStudents}
                      disabled={promoteClassStudents.length === 0}
                      className="w-4 h-4 accent-[#2563EB] rounded cursor-pointer"
                    />
                    <span>
                      Pilih Semua — Kelas {selectedPromoteClass}
                      <span className="font-normal text-slate-500 ml-1">
                        ({Number(selectedPromoteClass) >= 12 ? '→ Alumni / Lulus' : `→ Kelas ${Number(selectedPromoteClass) + 1}`})
                      </span>
                    </span>
                  </label>
                  <span className="text-[11px] font-semibold text-[#2563EB] tabular-nums">
                    {selectedStudentIds.length} / {promoteClassStudents.length} dipilih
                  </span>
                </div>

                <div className="divide-y divide-slate-100 max-h-[260px] overflow-y-auto bg-white">
                  {promoteClassStudents.length === 0 ? (
                    <div className="py-10 text-center text-xs text-slate-400">
                      Tidak ada siswa aktif di Kelas {selectedPromoteClass}.
                    </div>
                  ) : (
                    promoteClassStudents.map((s) => {
                      const checked = selectedStudentIds.includes(s.id);
                      return (
                        <div
                          key={s.id}
                          className={`px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 transition-colors ${
                            checked ? 'bg-blue-50/45' : 'hover:bg-slate-50'
                          }`}
                        >
                          <label className="flex items-center gap-3 min-w-0 cursor-pointer flex-1 select-none">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => togglePromoteStudent(s.id)}
                              className="w-4 h-4 accent-[#2563EB] rounded shrink-0 cursor-pointer"
                            />
                            <div className="min-w-0">
                              <div className="text-sm font-semibold text-[#0F172A] flex items-center gap-2 flex-wrap">
                                <span className="truncate">{s.name}</span>
                                {s.lastPromotionStatus === 'tidak_naik' && (
                                  <span className="text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded-md">
                                    Tidak Naik
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                                NIS {s.nis} · Kelas {s.kelas}
                              </div>
                            </div>
                          </label>

                          {/* Aksi per siswa */}
                          <div className="flex flex-wrap items-center gap-1.5 shrink-0 pl-7 sm:pl-0">
                            {nextPromoteClassLabel && (
                              <button
                                type="button"
                                onClick={() => handleSinglePromote(s)}
                                className="px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                                title={`Naik ke ${nextPromoteClassLabel}`}
                              >
                                <ArrowUpCircle className="w-3.5 h-3.5" />
                                <span>{nextPromoteClassLabel}</span>
                              </button>
                            )}
                            {isAlumniEligibleClass && (
                              <button
                                type="button"
                                onClick={() => handleSingleAlumniFromPromote(s)}
                                className="px-2.5 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                                title={`Luluskan ${s.name} ke Alumni`}
                              >
                                <GraduationCap className="w-3.5 h-3.5" />
                                <span>Alumni</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleSingleRetain(s)}
                              className="px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-700 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                              title={`Tetap tinggal di Kelas ${s.kelas}`}
                            >
                              <Ban className="w-3.5 h-3.5" />
                              <span>Tidak Naik</span>
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>

            {/* Footer massal (per kelas / siswa yang dicentang) */}
            <div className="p-5 pt-4 border-t border-slate-100 bg-[#F8FAFC] flex flex-wrap items-center justify-between gap-2.5">
              <button
                type="button"
                onClick={() => setShowPromotePopup(false)}
                className="px-4 py-2.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-xs font-semibold text-slate-600 cursor-pointer"
              >
                Tutup
              </button>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={selectedStudentIds.length === 0}
                  onClick={handleBulkRetain}
                  className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Ban className="w-4 h-4" />
                  <span>Tidak Naik Kelas ({selectedStudentIds.length})</span>
                </button>
                {nextPromoteClassLabel && (
                  <button
                    type="button"
                    disabled={selectedStudentIds.length === 0}
                    onClick={handleBulkPromote}
                    className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-semibold flex items-center gap-1.5 shadow-sm cursor-pointer whitespace-nowrap"
                  >
                    <ArrowUpCircle className="w-4 h-4" />
                    <span>
                      {nextPromoteClassLabel} ({selectedStudentIds.length})
                    </span>
                  </button>
                )}
                {isAlumniEligibleClass && (
                  <button
                    type="button"
                    disabled={selectedStudentIds.length === 0}
                    onClick={handleBulkAlumniFromPromote}
                    className="px-4 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-semibold flex items-center gap-1.5 shadow-sm cursor-pointer whitespace-nowrap"
                  >
                    <GraduationCap className="w-4 h-4" />
                    <span>Alumni ({selectedStudentIds.length})</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Popup Pilihan Alumni (Kelas 6, Kelas 9, Kelas 12) dengan tombol Keluar & Hapus */}
      {showAlumniPopup && (
        <div className="fixed inset-0 bg-slate-900/45 backdrop-blur-[2px] z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-2xl max-w-md w-full p-6">
            <div className="flex items-start justify-between gap-3 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-blue-50 text-[#2563EB] flex items-center justify-center shrink-0">
                  <GraduationCap className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-[#0F172A]">Menu Alumni (Lulus / Keluar)</h3>
                  <p className="text-xs text-slate-500">
                    Pilih kelas akhir untuk menonaktifkan akses login siswa secara otomatis.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAlumniPopup(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="Tutup popup alumni"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2.5 mb-4">
              {ALUMNI_CLASSES.map((k) => {
                const active = selectedAlumniClass === k;
                const countAktif = activeStudents.filter((s) => s.kelas === k).length;
                const countAlumni = alumniStudents.filter((s) => (s.graduatedFromClass || s.kelas) === k).length;
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => {
                      setSelectedAlumniClass(k);
                      setConfirmDeleteClass(false);
                      setConfirmCancelClass(false);
                    }}
                    className={`py-3.5 px-2.5 rounded-2xl border text-center transition-all cursor-pointer ${
                      active
                        ? 'bg-[#2563EB] border-[#2563EB] text-white shadow-md shadow-blue-500/20'
                        : 'bg-[#F8FAFC] border-slate-200 text-[#0F172A] hover:bg-blue-50 hover:border-blue-300'
                    }`}
                  >
                    <div className="flex items-center justify-center gap-1 text-sm font-bold">
                      {active && <Check className="w-4 h-4 shrink-0" />}
                      <span>Kelas {k}</span>
                    </div>
                    <div className={`text-[11px] mt-1 tabular-nums ${active ? 'text-blue-100' : 'text-slate-500'}`}>
                      {countAktif} aktif · {countAlumni} alumni
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="p-3.5 rounded-2xl bg-[#F8FAFC] border border-slate-200 text-xs text-slate-600 mb-5">
              Saat <strong>Kelas {selectedAlumniClass}</strong> diproses keluar/lulus, <strong>{selectedActiveCount} siswa aktif</strong> akan dipindahkan ke daftar Alumni dan <strong>otomatis tidak dapat login</strong> menggunakan NIS.
            </div>

            {confirmDeleteClass ? (
              <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 space-y-2.5">
                <p className="text-xs font-semibold text-rose-800">
                  Yakin hapus permanen {selectedActiveCount > 0 ? `${selectedActiveCount} siswa aktif` : `${selectedAlumniCount} data alumni`} Kelas {selectedAlumniClass}?
                </p>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteClass(false)}
                    className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer"
                  >
                    Kembali
                  </button>
                  <button
                    type="button"
                    onClick={handleDeleteClassAction}
                    className="px-3.5 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold cursor-pointer"
                  >
                    Ya, Hapus Permanen
                  </button>
                </div>
              </div>
            ) : confirmCancelClass ? (
              <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-2.5">
                <p className="text-xs font-semibold text-emerald-900">
                  Batalkan status keluar/lulus untuk <strong>{selectedAlumniCount} alumni</strong> Kelas {selectedAlumniClass} agar dapat login kembali?
                </p>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmCancelClass(false);
                      setShowAlumniPopup(false);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer"
                  >
                    Tutup Popup
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmRestoreAlumni}
                    className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    Ya, Batalkan Keluar
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2.5">
                <button
                  type="button"
                  onClick={handleGraduateAction}
                  className="py-2.5 px-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-sm font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <LogOut className="w-4 h-4 shrink-0" />
                  <span>Keluar</span>
                </button>
                <button
                  type="button"
                  onClick={handleCancelClick}
                  className="py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4 shrink-0" />
                  <span>Batal</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmCancelClass(false);
                    setConfirmDeleteClass(true);
                  }}
                  className="py-2.5 px-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4 shrink-0" />
                  <span>Hapus</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Single Add/Edit Modal */}
      {showForm && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-[2px] z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-2xl max-w-lg w-full p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-[#0F172A]">
                {editing ? 'Edit Data Siswa' : 'Tambah Siswa Baru'}
              </h3>
              <button type="button" onClick={() => setShowForm(false)} className="cursor-pointer text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmitSingle} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">NIS</label>
                  <input required value={nis} onChange={(e) => setNis(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Kelas</label>
                  <select value={kelas} onChange={(e) => setKelas(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white">
                    {CLASS_LIST.map((k) => <option key={k} value={k}>Kelas {k}</option>)}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Lengkap Siswa</label>
                <input required value={name} onChange={(e) => setName(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Jenis Kelamin</label>
                  <select value={gender} onChange={(e) => setGender(e.target.value as 'L' | 'P')} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white">
                    <option value="L">Laki-laki</option>
                    <option value="P">Perempuan</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Jenis Kode Otomatis</label>
                  <select value={codeMode} onChange={(e) => setCodeMode(e.target.value as CodeMode)} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white">
                    <option value="both">QR 2D & Barcode 1D</option>
                    <option value="qr">QR Code 2D Saja</option>
                    <option value="barcode">Barcode 1D Saja</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Orang Tua/Wali</label>
                  <input value={parentName} onChange={(e) => setParentName(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Chat ID / No. Bot Telegram</label>
                  <input value={telegramChatId} onChange={(e) => setTelegramChatId(e.target.value)} placeholder="Masukkan Chat ID Telegram" className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Foto Siswa (Opsional untuk Kartu ID)</label>
                <input type="file" accept="image/*" onChange={handlePhotoUpload} className="w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-blue-50 file:text-blue-700 file:font-semibold" />
              </div>
              {formError && (
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
                  {formError}
                </div>
              )}
              <div className="pt-2 flex justify-end gap-2">
                <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-600 cursor-pointer">Batal</button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-[#2563EB] text-white text-sm font-semibold cursor-pointer">Simpan</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* QR/Barcode Preview Modal */}
      {previewStudent && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-[2px] z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-2xl max-w-sm w-full p-6 text-center">
            <div className="flex justify-end">
              <button type="button" onClick={() => setPreviewStudent(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <h3 className="text-lg font-bold text-[#0F172A]">{previewStudent.name}</h3>
            <p className="text-xs text-slate-500 font-mono mt-0.5">
              NIS {previewStudent.nis} · Kelas {previewStudent.kelas}
            </p>
            <div className="mt-4 space-y-4">
              {(previewStudent.codeMode === 'qr' || previewStudent.codeMode === 'both') && previewQr && (
                <div>
                  <div className="text-[11px] font-semibold text-slate-500 mb-1">QR Code 2D</div>
                  <img src={previewQr} alt="QR Code" className="w-40 h-40 mx-auto rounded-xl border border-slate-200 p-1" />
                </div>
              )}
              {(previewStudent.codeMode === 'barcode' || previewStudent.codeMode === 'both') && previewBar && (
                <div>
                  <div className="text-[11px] font-semibold text-slate-500 mb-1">Barcode 1D (Code 128)</div>
                  <img src={previewBar} alt="Barcode 1D" className="mx-auto max-w-full rounded-lg border border-slate-200 p-1 bg-white" />
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
