import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  FileText,
  Send,
  X,
  XCircle,
} from 'lucide-react';
import { AppState, LeaveRequest, LeaveType, UserAccount } from '../types';
import { formatIndoDate, formatLocalDate, generateLeaveLetterBody } from '../data/seedData';

export type ReviewerRoleLabel = 'Administrator' | 'Guru' | 'Kepsek';

const REVIEWER_OPTIONS: ReviewerRoleLabel[] = ['Administrator', 'Guru', 'Kepsek'];

function defaultReviewerForRole(role: UserAccount['role']): ReviewerRoleLabel {
  if (role === 'guru') return 'Guru';
  if (role === 'kepsek') return 'Kepsek';
  return 'Administrator';
}

function normalizeReviewerLabel(
  raw: string | undefined,
  fallbackRole: UserAccount['role'],
): ReviewerRoleLabel {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'administrator' || s.includes('admin')) return 'Administrator';
  if (s === 'guru' || s.includes('guru') || s.includes('wali')) return 'Guru';
  if (s === 'kepsek' || s.includes('kepsek') || s.includes('kepala')) return 'Kepsek';
  return defaultReviewerForRole(fallbackRole);
}

interface LeavesViewProps {
  state: AppState;
  currentUser: UserAccount;
  onSubmitLeave: (req: LeaveRequest) => void;
  onReviewLeave: (leaveId: string, decision: 'Disetujui' | 'Ditolak', reviewer?: ReviewerRoleLabel) => void;
  onUpdateLeaveReviewer?: (leaveId: string, reviewer: ReviewerRoleLabel) => void;
}

export const LeavesView: React.FC<LeavesViewProps> = ({
  state,
  currentUser,
  onSubmitLeave,
  onReviewLeave,
  onUpdateLeaveReviewer,
}) => {
  const defaultStudent =
    currentUser.role === 'ortu'
      ? state.students.find((s) => s.id === currentUser.studentId) || state.students[0]
      : state.students[0];

  const [selectedStudentId, setSelectedStudentId] = useState(defaultStudent?.id || '');
  const [type, setType] = useState<LeaveType>('Ijin');
  const [startDate, setStartDate] = useState(formatLocalDate());
  const [endDate, setEndDate] = useState(formatLocalDate());
  const [reason, setReason] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'Semua' | 'Menunggu' | 'Disetujui' | 'Ditolak'>('Semua');
  const [previewLetter, setPreviewLetter] = useState<LeaveRequest | null>(null);
  const [feedback, setFeedback] = useState('');
  const [selectedReviewers, setSelectedReviewers] = useState<Record<string, ReviewerRoleLabel>>({});

  const getRowReviewer = (lv: LeaveRequest): ReviewerRoleLabel =>
    selectedReviewers[lv.id] || normalizeReviewerLabel(lv.reviewedBy, currentUser.role);

  const handleReviewerChange = (lv: LeaveRequest, nextReviewer: ReviewerRoleLabel) => {
    setSelectedReviewers((prev) => ({ ...prev, [lv.id]: nextReviewer }));
    if (onUpdateLeaveReviewer) {
      onUpdateLeaveReviewer(lv.id, nextReviewer);
    }
    if (previewLetter && previewLetter.id === lv.id) {
      setPreviewLetter({ ...previewLetter, reviewedBy: nextReviewer });
    }
  };

  const canCreate = currentUser.role === 'ortu' || currentUser.role === 'admin';
  const canReview = currentUser.role === 'admin' || currentUser.role === 'guru' || currentUser.role === 'kepsek';

  const visibleLeaves = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.leaveRequests.filter((lv) => {
      if (currentUser.role === 'guru' && currentUser.assignedClass && lv.kelas !== currentUser.assignedClass) return false;
      if (currentUser.role === 'ortu' && currentUser.studentId && lv.studentId !== currentUser.studentId) return false;
      if (statusFilter !== 'Semua' && lv.status !== statusFilter) return false;
      if (q) {
        return (
          lv.studentName.toLowerCase().includes(q) ||
          lv.nis.toLowerCase().includes(q) ||
          lv.parentName.toLowerCase().includes(q) ||
          lv.type.toLowerCase().includes(q) ||
          lv.reason.toLowerCase().includes(q) ||
          lv.kelas.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [state.leaveRequests, currentUser, search, statusFilter]);

  const statusCounts = useMemo(() => {
    const scoped = state.leaveRequests.filter((lv) => {
      if (currentUser.role === 'guru' && currentUser.assignedClass && lv.kelas !== currentUser.assignedClass) return false;
      if (currentUser.role === 'ortu' && currentUser.studentId && lv.studentId !== currentUser.studentId) return false;
      return true;
    });
    return {
      Semua: scoped.length,
      Menunggu: scoped.filter((l) => l.status === 'Menunggu').length,
      Disetujui: scoped.filter((l) => l.status === 'Disetujui').length,
      Ditolak: scoped.filter((l) => l.status === 'Ditolak').length,
    };
  }, [state.leaveRequests, currentUser]);

  const activeStudent = state.students.find((s) => s.id === selectedStudentId) || defaultStudent;

  const liveTemplate = activeStudent
    ? generateLeaveLetterBody({
        schoolName: state.profile.name,
        schoolAddress: state.profile.address,
        studentName: activeStudent.name,
        nis: activeStudent.nis,
        kelas: activeStudent.kelas,
        parentName: activeStudent.parentName,
        type,
        startDate,
        endDate,
        reason,
      })
    : '';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeStudent) return;
    const req: LeaveRequest = {
      id: `lv-${Date.now()}`,
      studentId: activeStudent.id,
      nis: activeStudent.nis,
      studentName: activeStudent.name,
      kelas: activeStudent.kelas,
      parentName: activeStudent.parentName,
      type,
      startDate,
      endDate,
      reason: reason.trim() || `Pengajuan ${type} siswa.`,
      letterBody: liveTemplate,
      status: 'Menunggu',
      createdAt: formatLocalDate(),
    };
    onSubmitLeave(req);
    setReason('');
    setFeedback(`Surat ${type} untuk ${activeStudent.name} telah dikirim ke Wali Kelas, Admin, dan Kepala Sekolah.`);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#0F172A] tracking-tight">Pengajuan Surat Ijin, Sakit & Keluarga</h1>
        <p className="text-sm text-slate-500 mt-1">
          Template surat otomatis untuk orang tua siswa — langsung diterima di dasbor Admin, Guru Kelas, dan Kepala Sekolah.
        </p>
      </div>

      {feedback && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800 flex items-center justify-between">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback('')} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Form Pengajuan Surat (di atas) */}
      {canCreate && (
        <div className="bg-white rounded-3xl p-6 shadow-[0_8px_24px_-10px_rgba(15,23,42,0.08)]">
          <h2 className="text-lg font-bold text-[#0F172A] mb-4">Buat Pengajuan Surat Baru</h2>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-6 space-y-3.5">
                {currentUser.role !== 'ortu' && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Pilih Siswa</label>
                    <select
                      value={selectedStudentId}
                      onChange={(e) => setSelectedStudentId(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
                    >
                      {state.students.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} (Kelas {s.kelas} · {s.nis})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Jenis Surat</label>
                  <div className="grid grid-cols-3 gap-1.5 bg-[#F1F5F9] p-1 rounded-xl">
                    {(['Ijin', 'Sakit', 'Kepentingan Keluarga'] as LeaveType[]).map((item) => (
                      <button
                        key={item}
                        type="button"
                        onClick={() => setType(item)}
                        className={`py-2 px-1.5 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                          type === item ? 'bg-white text-[#2563EB] shadow-sm' : 'text-slate-600'
                        }`}
                      >
                        {item === 'Kepentingan Keluarga' ? 'Keluarga' : item}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Mulai Tanggal</label>
                    <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Sampai Tanggal</label>
                    <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs" />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Alasan / Keterangan</label>
                  <textarea
                    rows={3}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Tuliskan alasan singkat (otomatis dimasukkan ke template surat)..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
              </div>

              <div className="lg:col-span-6 flex flex-col">
                <div className="text-[11px] font-semibold text-slate-500 mb-1">Pratinjau Template Surat Otomatis:</div>
                <pre className="flex-1 p-3.5 rounded-xl bg-[#F8FAFC] border border-slate-200 text-xs text-slate-700 whitespace-pre-wrap font-sans max-h-64 overflow-y-auto leading-relaxed">
                  {liveTemplate}
                </pre>
              </div>
            </div>

            <button
              type="submit"
              className="w-full sm:w-auto sm:min-w-[260px] py-2.5 px-5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold flex items-center justify-center gap-2 shadow-sm cursor-pointer"
            >
              <Send className="w-4 h-4" />
              <span>Kirim Surat ke Sekolah</span>
            </button>
          </form>
        </div>
      )}

      {/* Daftar Surat Masuk & Status Pengajuan (Tabel Lengkap di bawah tombol Kirim Surat ke Sekolah) */}
      <div className="bg-white rounded-3xl p-6 shadow-[0_8px_24px_-10px_rgba(15,23,42,0.08)] space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#0F172A]">Daftar Surat Masuk & Status Pengajuan</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Rekap seluruh pengajuan surat ijin, sakit, dan kepentingan keluarga dari orang tua siswa.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari siswa, NIS, ortu, atau alasan..."
              className="px-3.5 py-2 rounded-xl bg-[#F8FAFC] border border-slate-200 text-xs w-full sm:w-60 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
            <div className="flex items-center gap-1 bg-[#F1F5F9] p-1 rounded-xl">
              {(['Semua', 'Menunggu', 'Disetujui', 'Ditolak'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                    statusFilter === st ? 'bg-white text-[#2563EB] shadow-sm' : 'text-slate-600'
                  }`}
                >
                  {st} ({statusCounts[st]})
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto rounded-2xl border border-slate-200/80">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase tracking-wide">
                <th className="py-3 px-3 text-center w-10">No</th>
                <th className="py-3 px-3 whitespace-nowrap">Tgl Kirim</th>
                <th className="py-3 px-3 whitespace-nowrap">Nama Siswa</th>
                <th className="py-3 px-3 whitespace-nowrap">NIS</th>
                <th className="py-3 px-3 text-center whitespace-nowrap">Kelas</th>
                <th className="py-3 px-3 whitespace-nowrap">Orang Tua / Wali</th>
                <th className="py-3 px-3 whitespace-nowrap">Jenis Surat</th>
                <th className="py-3 px-3 whitespace-nowrap">Tanggal Ijin</th>
                <th className="py-3 px-3 min-w-[180px]">Alasan / Keterangan</th>
                <th className="py-3 px-3 whitespace-nowrap">Status</th>
                <th className="py-3 px-3 whitespace-nowrap">Pemeriksa</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {visibleLeaves.length === 0 ? (
                <tr>
                  <td colSpan={12} className="py-12 text-center text-sm text-slate-400">
                    Belum ada pengajuan surat yang sesuai filter pada akun ini.
                  </td>
                </tr>
              ) : (
                visibleLeaves.map((lv, idx) => (
                  <tr key={lv.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-3 text-center text-slate-500 tabular-nums">{idx + 1}</td>
                    <td className="py-3 px-3 font-mono text-[11px] text-slate-600 whitespace-nowrap tabular-nums">
                      {lv.createdAt}
                    </td>
                    <td className="py-3 px-3 font-semibold text-[#0F172A] whitespace-nowrap">
                      {lv.studentName}
                    </td>
                    <td className="py-3 px-3 font-mono text-[11px] text-slate-600 whitespace-nowrap tabular-nums">
                      {lv.nis}
                    </td>
                    <td className="py-3 px-3 text-center font-medium text-slate-700 whitespace-nowrap">
                      Kelas {lv.kelas}
                    </td>
                    <td className="py-3 px-3 text-slate-700 whitespace-nowrap">
                      {lv.parentName}
                    </td>
                    <td className="py-3 px-3 font-semibold text-[#2563EB] whitespace-nowrap">
                      {lv.type}
                    </td>
                    <td className="py-3 px-3 text-slate-600 whitespace-nowrap">
                      {formatIndoDate(lv.startDate)}
                      {lv.endDate !== lv.startDate ? ` s.d. ${formatIndoDate(lv.endDate)}` : ''}
                    </td>
                    <td className="py-3 px-3 text-slate-600 leading-relaxed max-w-[260px]">
                      {lv.reason}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span
                        className={`font-bold ${
                          lv.status === 'Disetujui'
                            ? 'text-emerald-600'
                            : lv.status === 'Ditolak'
                            ? 'text-rose-600'
                            : 'text-amber-600'
                        }`}
                      >
                        {lv.status}
                      </span>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      {canReview ? (
                        <select
                          aria-label={`Pilih pemeriksa untuk ${lv.studentName}`}
                          value={getRowReviewer(lv)}
                          onChange={(e) =>
                            handleReviewerChange(lv, e.target.value as ReviewerRoleLabel)
                          }
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-[#F8FAFC] hover:border-blue-300 text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 cursor-pointer"
                        >
                          {REVIEWER_OPTIONS.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="text-slate-500">{lv.reviewedBy || '-'}</span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setPreviewLetter(lv)}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold inline-flex items-center gap-1 cursor-pointer"
                          title="Lihat Surat Lengkap"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">Lihat</span>
                        </button>

                        {canReview && lv.status === 'Menunggu' && (
                          <>
                            <button
                              type="button"
                              onClick={() => onReviewLeave(lv.id, 'Disetujui', getRowReviewer(lv))}
                              className="p-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 cursor-pointer"
                              title={`Setujui sebagai ${getRowReviewer(lv)} & Catat Presensi`}
                            >
                              <CheckCircle2 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onReviewLeave(lv.id, 'Ditolak', getRowReviewer(lv))}
                              className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer"
                              title={`Tolak sebagai ${getRowReviewer(lv)}`}
                            >
                              <XCircle className="w-4 h-4" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Letter Modal */}
      {previewLetter && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-[2px] z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-2xl max-w-xl w-full p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <FileText className="w-5 h-5 text-[#2563EB]" />
                <h3 className="font-bold text-[#0F172A]">Surat {previewLetter.type} — {previewLetter.studentName}</h3>
              </div>
              <button type="button" onClick={() => setPreviewLetter(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <pre className="whitespace-pre-wrap font-sans text-sm text-slate-800 leading-relaxed bg-[#F8FAFC] p-5 rounded-2xl border border-slate-200">
              {previewLetter.letterBody}
            </pre>
            <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
              {canReview && (
                <div className="flex items-center gap-1.5 mr-auto">
                  <span className="text-xs font-semibold text-slate-600">Pemeriksa:</span>
                  <select
                    aria-label="Pilih pemeriksa surat"
                    value={getRowReviewer(previewLetter)}
                    onChange={(e) =>
                      handleReviewerChange(previewLetter, e.target.value as ReviewerRoleLabel)
                    }
                    className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-[#F8FAFC] text-xs font-semibold text-slate-700 cursor-pointer"
                  >
                    {REVIEWER_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {canReview && previewLetter.status === 'Menunggu' && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      onReviewLeave(previewLetter.id, 'Ditolak', getRowReviewer(previewLetter));
                      setPreviewLetter(null);
                    }}
                    className="px-4 py-2 rounded-xl bg-rose-50 text-rose-700 text-xs font-semibold cursor-pointer"
                  >
                    Tolak
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onReviewLeave(previewLetter.id, 'Disetujui', getRowReviewer(previewLetter));
                      setPreviewLetter(null);
                    }}
                    className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold cursor-pointer"
                  >
                    Setujui Surat
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => setPreviewLetter(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
