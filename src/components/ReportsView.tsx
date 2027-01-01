import React, { useMemo, useState } from 'react';
import {
  Download,
  FileSpreadsheet,
  FileText,
  Printer,
  X,
} from 'lucide-react';
import {
  AppState,
  CLASS_LIST,
  ReportPeriod,
  UserAccount,
} from '../types';
import { formatLocalDate } from '../data/seedData';
import {
  buildMonthlyMatrixData,
  buildReportHtml,
  downloadReportPdfA4,
  exportReportExcel,
  exportReportPDF,
  exportReportWord,
  PageOrientation,
} from '../utils/exportUtils';

interface ReportsViewProps {
  state: AppState;
  currentUser: UserAccount;
}

const PERIOD_LABELS: { id: ReportPeriod; label: string }[] = [
  { id: 'harian', label: 'Harian' },
  { id: 'mingguan', label: 'Mingguan' },
  { id: 'bulanan', label: 'Bulanan' },
  { id: 'semester1', label: 'Semester 1 (Jul–Des)' },
  { id: 'semester2', label: 'Semester 2 (Jan–Jun)' },
  { id: 'tahunan', label: 'Tahunan' },
];

export const ReportsView: React.FC<ReportsViewProps> = ({ state, currentUser }) => {
  const [period, setPeriod] = useState<ReportPeriod>('mingguan');
  const [classFilter, setClassFilter] = useState<string>(
    currentUser.role === 'guru' && currentUser.assignedClass ? currentUser.assignedClass : 'all',
  );
  const [selectedDate, setSelectedDate] = useState(formatLocalDate());
  const [selectedYear, setSelectedYear] = useState(String(new Date().getFullYear()));

  // A4 Print Preview modal state
  const [showPrintPreview, setShowPrintPreview] = useState(false);
  const [printOrientation, setPrintOrientation] = useState<PageOrientation>('portrait');
  const [showTeacherSignature, setShowTeacherSignature] = useState(true);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [pdfNotice, setPdfNotice] = useState('');
  const [previewFrameHeight, setPreviewFrameHeight] = useState(1123);

  const filteredRecords = useMemo(() => {
    const baseDate = new Date(`${selectedDate}T00:00:00`);
    const weekStart = new Date(baseDate);
    weekStart.setDate(baseDate.getDate() - 6);
    const weekStartStr = formatLocalDate(weekStart);
    const monthPrefix = selectedDate.slice(0, 7);

    return state.attendance
      .filter((r) => {
        if (currentUser.role === 'guru' && currentUser.assignedClass && r.kelas !== currentUser.assignedClass) {
          return false;
        }
        if (currentUser.role === 'ortu' && currentUser.studentId && r.studentId !== currentUser.studentId) {
          return false;
        }
        if (classFilter !== 'all' && r.kelas !== classFilter) {
          return false;
        }
        const yr = r.date.slice(0, 4);
        const mo = Number(r.date.slice(5, 7));
        if (period === 'harian') return r.date === selectedDate;
        if (period === 'mingguan') return r.date >= weekStartStr && r.date <= selectedDate;
        if (period === 'bulanan') return r.date.startsWith(monthPrefix);
        if (period === 'semester1') return yr === selectedYear && mo >= 7 && mo <= 12;
        if (period === 'semester2') return yr === selectedYear && mo >= 1 && mo <= 6;
        return yr === selectedYear;
      })
      .sort((a, b) => (a.date === b.date ? b.timestamp - a.timestamp : b.date.localeCompare(a.date)));
  }, [state.attendance, currentUser, classFilter, period, selectedDate, selectedYear]);

  const summary = useMemo(() => {
    return {
      total: filteredRecords.length,
      hadir: filteredRecords.filter((r) => r.status === 'Hadir').length,
      terlambat: filteredRecords.filter((r) => r.status === 'Hadir Terlambat').length,
      ijin: filteredRecords.filter((r) => r.status === 'Ijin').length,
      sakit: filteredRecords.filter((r) => r.status === 'Sakit').length,
      alfa: filteredRecords.filter((r) => r.status === 'Alfa').length,
    };
  }, [filteredRecords]);

  const periodLabel = PERIOD_LABELS.find((p) => p.id === period)?.label || period;
  const classLabel = classFilter === 'all' ? 'Seluruh Kelas (1–12)' : `Kelas ${classFilter}`;
  const selectedMonthYear = selectedDate.slice(0, 7);

  const monthlyMatrix = useMemo(() => {
    if (period !== 'bulanan') return undefined;
    const effectiveClassFilter =
      currentUser.role === 'guru' && currentUser.assignedClass
        ? currentUser.assignedClass
        : classFilter;
    return buildMonthlyMatrixData({
      students: state.students,
      records: state.attendance,
      monthYear: selectedMonthYear,
      classFilter: effectiveClassFilter,
      onlyStudentId: currentUser.role === 'ortu' ? currentUser.studentId : undefined,
    });
  }, [period, state.students, state.attendance, selectedMonthYear, classFilter, currentUser]);

  const reportTitle =
    period === 'bulanan' && monthlyMatrix
      ? monthlyMatrix.titleLine
      : `Laporan Presensi ${periodLabel}`;
  const reportSubtitle =
    currentUser.role === 'ortu'
      ? `Rekap Kehadiran Ananda · ${classLabel} · Tahun ${period === 'bulanan' && monthlyMatrix ? monthlyMatrix.year : selectedYear}`
      : `${classLabel} · ${state.profile.name} · ${period === 'bulanan' && monthlyMatrix ? monthlyMatrix.monthLabel : `Tahun ${selectedYear}`}`;
  const filename =
    period === 'bulanan'
      ? `laporan-presensi-bulanan-${selectedMonthYear}-${classFilter}`
      : `laporan-presensi-${period}-${classFilter}`;

  // Automatically resolve Wali Kelas assigned to the selected class
  const assignedTeacher = useMemo(() => {
    if (currentUser.role === 'guru') return { name: currentUser.name, nip: currentUser.nip || '' };
    if (classFilter === 'all') return { name: '', nip: '' };
    const guruMatch = state.users.find(
      (u) => u.active && u.assignedClass === classFilter && u.role === 'guru',
    );
    if (guruMatch) return { name: guruMatch.name, nip: guruMatch.nip || '' };
    const anyMatch = state.users.find((u) => u.active && u.assignedClass === classFilter);
    return { name: anyMatch?.name || '', nip: anyMatch?.nip || '' };
  }, [currentUser, classFilter, state.users]);
  const assignedTeacherName = assignedTeacher.name;
  const assignedTeacherNip = assignedTeacher.nip;

  const canExportExcel = currentUser.role === 'admin' || currentUser.role === 'kepsek';

  const previewHtml = useMemo(() => {
    if (!showPrintPreview) return '';
    return buildReportHtml({
      title: reportTitle,
      subtitle: reportSubtitle,
      records: filteredRecords,
      profile: state.profile,
      orientation: printOrientation,
      classLabel,
      periodLabel,
      printedBy: currentUser.name,
      showTeacherSignature,
      teacherName: assignedTeacherName,
      teacherNip: assignedTeacherNip,
      monthlyMatrix,
    });
  }, [
    showPrintPreview,
    reportTitle,
    reportSubtitle,
    filteredRecords,
    state.profile,
    printOrientation,
    classLabel,
    periodLabel,
    currentUser.name,
    showTeacherSignature,
    assignedTeacherName,
    assignedTeacherNip,
    monthlyMatrix,
  ]);

  const handlePrintDialog = () => {
    exportReportPDF({
      title: reportTitle,
      subtitle: reportSubtitle,
      records: filteredRecords,
      profile: state.profile,
      orientation: printOrientation,
      classLabel,
      periodLabel,
      printedBy: currentUser.name,
      showTeacherSignature,
      teacherName: assignedTeacherName,
      teacherNip: assignedTeacherNip,
      monthlyMatrix,
    });
    setPdfNotice('Dialog cetak dibuka. Jika browser pratinjau memblokir popup cetak, gunakan tombol "Download PDF (A4)".');
    setTimeout(() => setPdfNotice(''), 6000);
  };

  const handleDownloadPdf = async () => {
    setGeneratingPdf(true);
    setPdfNotice('');
    try {
      await downloadReportPdfA4({
        title: reportTitle,
        subtitle: reportSubtitle,
        records: filteredRecords,
        profile: state.profile,
        orientation: printOrientation,
        classLabel,
        periodLabel,
        printedBy: currentUser.name,
        showTeacherSignature,
        teacherName: assignedTeacherName,
        teacherNip: assignedTeacherNip,
        filename,
        monthlyMatrix,
      });
      setPdfNotice(`File PDF A4 (${printOrientation === 'portrait' ? 'Potret' : 'Lanskap'}) berhasil diunduh.`);
      setTimeout(() => setPdfNotice(''), 5000);
    } catch {
      setPdfNotice('Gagal membuat PDF. Silakan coba tombol Cetak Printer.');
    } finally {
      setGeneratingPdf(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0F172A] tracking-tight">
            {currentUser.role === 'kepsek'
              ? 'Laporan Monitoring Kepala Sekolah'
              : currentUser.role === 'ortu'
              ? 'Laporan Kehadiran Anak'
              : 'Laporan Presensi Siswa'}
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Filter laporan harian, mingguan, bulanan, per semester, hingga tahunan — cetak rapi ukuran kertas A4 (PDF), Excel, dan Word.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setPdfNotice('');
              if (period === 'bulanan') {
                setPrintOrientation('landscape');
              }
              setShowPrintPreview(true);
            }}
            className="px-4 py-2 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold flex items-center gap-1.5 shadow-sm cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-4 h-4" />
            <span>Cetak / PDF (A4)</span>
          </button>
          {canExportExcel && (
            <button
              type="button"
              onClick={() =>
                exportReportExcel({
                  title: reportTitle,
                  subtitle: reportSubtitle,
                  records: filteredRecords,
                  profile: state.profile,
                  filename,
                  classLabel,
                  periodLabel,
                  printedBy: currentUser.name,
                  teacherName: assignedTeacherName,
                  teacherNip: assignedTeacherNip,
                  monthlyMatrix,
                })
              }
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 shadow-sm cursor-pointer whitespace-nowrap"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Export Excel</span>
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              exportReportWord({
                title: reportTitle,
                subtitle: reportSubtitle,
                records: filteredRecords,
                profile: state.profile,
                filename,
                orientation: period === 'bulanan' ? 'landscape' : printOrientation,
                classLabel,
                periodLabel,
                printedBy: currentUser.name,
                showTeacherSignature,
                teacherName: assignedTeacherName,
                teacherNip: assignedTeacherNip,
                monthlyMatrix,
              })
            }
            className="px-4 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <FileText className="w-4 h-4 text-[#2563EB]" />
            <span>Export Word</span>
          </button>
        </div>
      </div>

      {/* Filters Card */}
      <div className="bg-white rounded-3xl p-5 shadow-[0_8px_24px_-10px_rgba(15,23,42,0.08)] space-y-4">
        <div className="flex flex-wrap items-center gap-1.5 bg-[#F1F5F9] p-1.5 rounded-2xl w-fit max-w-full overflow-x-auto">
          {PERIOD_LABELS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPeriod(p.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                period === p.id ? 'bg-white text-[#2563EB] shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {currentUser.role !== 'ortu' && currentUser.role !== 'guru' && (
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-600">Kelas:</span>
              <select
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
                className="px-3 py-2 rounded-xl bg-[#F8FAFC] border border-slate-200 text-xs font-semibold text-slate-700"
              >
                <option value="all">Seluruh Kelas (1–12)</option>
                {CLASS_LIST.map((k) => (
                  <option key={k} value={k}>Kelas {k}</option>
                ))}
              </select>
            </div>
          )}

          {(period === 'harian' || period === 'mingguan') && (
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-600">Tanggal Acuan:</span>
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="px-3 py-2 rounded-xl bg-[#F8FAFC] border border-slate-200 text-xs font-semibold text-slate-700"
              />
            </div>
          )}

          {period === 'bulanan' && (
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-600">Bulan:</span>
              <input
                type="month"
                value={selectedMonthYear}
                onChange={(e) => {
                  if (e.target.value) {
                    setSelectedDate(`${e.target.value}-01`);
                  }
                }}
                className="px-3 py-2 rounded-xl bg-[#F8FAFC] border border-slate-200 text-xs font-semibold text-slate-700"
              />
            </div>
          )}

          {(period === 'semester1' || period === 'semester2' || period === 'tahunan') && (
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-600">Tahun:</span>
              <input
                type="number"
                value={selectedYear}
                onChange={(e) => setSelectedYear(e.target.value)}
                className="w-24 px-3 py-2 rounded-xl bg-[#F8FAFC] border border-slate-200 text-xs font-semibold text-slate-700 tabular-nums"
              />
            </div>
          )}
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: 'Total Data', value: summary.total, color: 'text-[#0F172A]' },
          { label: 'Hadir', value: summary.hadir, color: 'text-emerald-600' },
          { label: 'Terlambat', value: summary.terlambat, color: 'text-amber-600' },
          { label: 'Ijin', value: summary.ijin, color: 'text-blue-600' },
          { label: 'Sakit', value: summary.sakit, color: 'text-violet-600' },
          { label: 'Alfa', value: summary.alfa, color: 'text-rose-600' },
        ].map((item) => (
          <div key={item.label} className="bg-white rounded-2xl p-4 shadow-sm text-center">
            <div className="text-xs font-medium text-slate-500">{item.label}</div>
            <div className={`text-2xl font-bold tabular-nums mt-1 ${item.color}`}>{item.value}</div>
          </div>
        ))}
      </div>

      {/* Data Table */}
      {period === 'bulanan' && monthlyMatrix ? (
        <div className="bg-white rounded-3xl p-5 sm:p-7 shadow-[0_8px_24px_-10px_rgba(15,23,42,0.08)]">
          {/* Kop Laporan Bulanan */}
          <div className="flex flex-col sm:flex-row items-center justify-center gap-4 pb-5">
            <div className="w-16 h-16 shrink-0 flex items-center justify-center overflow-hidden rounded-xl">
              {state.profile.logoUrl ? (
                <img
                  src={state.profile.logoUrl}
                  alt="Logo Sekolah"
                  className="w-16 h-16 object-contain"
                />
              ) : (
                <div className="w-14 h-14 rounded-xl bg-[#0F172A] text-amber-300 font-bold text-sm flex items-center justify-center">
                  SG
                </div>
              )}
            </div>
            <div className="text-center">
              <div className="text-xs uppercase tracking-wide text-slate-500 font-medium">
                Sistem Presensi Siswa · NPSN {state.profile.npsn}
              </div>
              <h2 className="text-xl font-bold text-[#0F172A] uppercase tracking-tight mt-0.5">
                {state.profile.name}
              </h2>
              <div className="text-xs text-slate-500 mt-0.5">
                {state.profile.address}
                {state.profile.phone ? ` | Telp: ${state.profile.phone}` : ''}
                {state.profile.whatsapp ? ` | WA: ${state.profile.whatsapp}` : ''}
                {state.profile.telegram?.trim() ? ` | TG: ${state.profile.telegram.trim()}` : ''}
              </div>
              <div className="text-sm sm:text-[15px] text-[#0F172A] mt-2 font-medium">
                {monthlyMatrix.titleLine}
              </div>
            </div>
          </div>

          {/* Tabel Rekapitulasi Kehadiran Bulanan */}
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full border-collapse text-xs min-w-[980px]">
              <thead>
                <tr className="bg-[#F8FAFC] text-[#0F172A]">
                  <th
                    rowSpan={2}
                    className="border border-slate-200 px-2 py-2.5 text-center font-bold w-10"
                  >
                    No
                  </th>
                  <th
                    rowSpan={2}
                    className="border border-slate-200 px-2.5 py-2.5 text-center font-bold w-20"
                  >
                    NIS
                  </th>
                  <th
                    rowSpan={2}
                    className="border border-slate-200 px-3 py-2.5 text-left font-bold min-w-[210px]"
                  >
                    Nama Murid
                  </th>
                  <th
                    rowSpan={2}
                    className="border border-slate-200 px-2 py-2.5 text-center font-bold w-11"
                  >
                    L/P
                  </th>
                  <th
                    colSpan={monthlyMatrix.daysInMonth}
                    className="border border-slate-200 px-2 py-2 text-center font-bold"
                  >
                    Tanggal ({monthlyMatrix.monthLabel})
                  </th>
                  <th
                    colSpan={5}
                    className="border border-slate-200 px-2 py-2 text-center font-bold"
                  >
                    Rekap
                  </th>
                  <th
                    rowSpan={2}
                    className="border border-slate-200 px-2 py-2.5 text-center font-bold text-[#162C75] w-12 min-w-[44px]"
                  >
                    %
                  </th>
                </tr>
                <tr className="bg-[#F8FAFC] text-[#0F172A]">
                  {Array.from({ length: monthlyMatrix.daysInMonth }, (_, i) => (
                    <th
                      key={i + 1}
                      className="border border-slate-200 px-0.5 py-1.5 text-center font-bold tabular-nums w-6 min-w-[24px]"
                    >
                      {i + 1}
                    </th>
                  ))}
                  <th className="border border-slate-200 px-1.5 py-1.5 text-center font-bold text-emerald-700 w-8 min-w-[28px]">
                    H
                  </th>
                  <th className="border border-slate-200 px-1.5 py-1.5 text-center font-bold text-amber-500 w-8 min-w-[28px]">
                    T
                  </th>
                  <th className="border border-slate-200 px-1.5 py-1.5 text-center font-bold text-blue-600 w-8 min-w-[28px]">
                    I
                  </th>
                  <th className="border border-slate-200 px-1.5 py-1.5 text-center font-bold text-violet-600 w-8 min-w-[28px]">
                    S
                  </th>
                  <th className="border border-slate-200 px-1.5 py-1.5 text-center font-bold text-rose-600 w-8 min-w-[28px]">
                    A
                  </th>
                </tr>
              </thead>
              <tbody>
                {monthlyMatrix.rows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={4 + monthlyMatrix.daysInMonth + 6}
                      className="py-12 text-center text-slate-400 text-sm"
                    >
                      Belum ada data murid aktif pada kelas yang dipilih.
                    </td>
                  </tr>
                ) : (
                  monthlyMatrix.rows.map((row, idx) => (
                    <tr key={row.studentId} className="hover:bg-slate-50/70">
                      <td className="border border-slate-200 px-2 py-2 text-center text-slate-600 tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="border border-slate-200 px-2.5 py-2 text-center text-slate-600 tabular-nums whitespace-nowrap">
                        {row.nis}
                      </td>
                      <td className="border border-slate-200 px-3 py-2 font-medium text-[#0F172A] whitespace-nowrap">
                        {row.name.toUpperCase()}
                      </td>
                      <td className="border border-slate-200 px-2 py-2 text-center text-slate-700">
                        {row.gender}
                      </td>
                      {row.days.map((code, dayIdx) => (
                        <td
                          key={dayIdx}
                          className={`border border-slate-200 px-0.5 py-2 text-center tabular-nums ${
                            code === 'H'
                              ? 'text-emerald-700 font-bold'
                              : code === 'T'
                              ? 'text-amber-500 font-bold'
                              : code === 'I'
                              ? 'text-blue-600 font-bold'
                              : code === 'S'
                              ? 'text-violet-600 font-bold'
                              : code === 'A'
                              ? 'text-rose-600 font-bold'
                              : 'text-slate-400'
                          }`}
                        >
                          {code}
                        </td>
                      ))}
                      <td className="border border-slate-200 px-1.5 py-2 text-center font-bold text-emerald-700 tabular-nums">
                        {row.totals.H}
                      </td>
                      <td className="border border-slate-200 px-1.5 py-2 text-center font-bold text-amber-500 tabular-nums">
                        {row.totals.T}
                      </td>
                      <td className="border border-slate-200 px-1.5 py-2 text-center font-bold text-blue-600 tabular-nums">
                        {row.totals.I}
                      </td>
                      <td className="border border-slate-200 px-1.5 py-2 text-center font-bold text-violet-600 tabular-nums">
                        {row.totals.S}
                      </td>
                      <td className="border border-slate-200 px-1.5 py-2 text-center font-bold text-rose-600 tabular-nums">
                        {row.totals.A}
                      </td>
                      <td className="border border-slate-200 px-2 py-2 text-center font-bold text-[#162C75] tabular-nums whitespace-nowrap">
                        {row.pct}%
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-semibold text-slate-600">Keterangan:</span>
              <span><strong className="text-emerald-700">H</strong> = Hadir</span>
              <span><strong className="text-amber-500">T</strong> = Terlambat</span>
              <span><strong className="text-blue-600">I</strong> = Ijin</span>
              <span><strong className="text-violet-600">S</strong> = Sakit</span>
              <span><strong className="text-rose-600">A</strong> = Alfa</span>
              <span><strong className="text-slate-400">-</strong> = Belum ada catatan</span>
            </div>
            <span className="tabular-nums">{monthlyMatrix.rows.length} murid</span>
          </div>
        </div>
      ) : (
        <div className="bg-white rounded-3xl p-6 shadow-[0_8px_24px_-10px_rgba(15,23,42,0.08)]">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-lg font-bold text-[#0F172A]">{reportTitle}</h2>
              <p className="text-xs text-slate-500 mt-0.5">{reportSubtitle}</p>
            </div>
            <span className="text-xs text-slate-500 tabular-nums">{filteredRecords.length} baris</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                  <th className="py-3 pr-2">Tanggal</th>
                  <th className="py-3 px-2">NIS</th>
                  <th className="py-3 px-2">Nama Siswa</th>
                  <th className="py-3 px-2">Kelas</th>
                  <th className="py-3 px-2">Masuk</th>
                  <th className="py-3 px-2">Pulang</th>
                  <th className="py-3 px-2">Status</th>
                  <th className="py-3 pl-2">Metode</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredRecords.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-slate-400 text-sm">
                      Belum ada data presensi pada rentang filter yang dipilih.
                    </td>
                  </tr>
                ) : (
                  filteredRecords.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/70">
                      <td className="py-3 pr-2 font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">{r.date}</td>
                      <td className="py-3 px-2 font-mono text-xs text-slate-600 tabular-nums">{r.nis}</td>
                      <td className="py-3 px-2 font-semibold text-[#0F172A]">{r.studentName}</td>
                      <td className="py-3 px-2 text-slate-600 whitespace-nowrap">Kelas {r.kelas}</td>
                      <td className="py-3 px-2 font-mono text-xs text-slate-700 tabular-nums">{r.timeIn || '-'}</td>
                      <td className="py-3 px-2 font-mono text-xs text-slate-700 tabular-nums">{r.timeOut || '-'}</td>
                      <td className="py-3 px-2">
                        <span
                          className={`text-xs font-semibold ${
                            r.status === 'Hadir'
                              ? 'text-emerald-600'
                              : r.status === 'Hadir Terlambat'
                              ? 'text-amber-600'
                              : r.status === 'Ijin'
                              ? 'text-blue-600'
                              : r.status === 'Sakit'
                              ? 'text-violet-600'
                              : 'text-rose-600'
                          }`}
                        >
                          {r.status}
                        </span>
                      </td>
                      <td className="py-3 pl-2 text-xs text-slate-500 whitespace-nowrap">{r.scanMethod}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal Pratinjau Cetak Kertas A4 Presisi */}
      {showPrintPreview && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-[2px] z-50 flex flex-col p-3 sm:p-5">
          <div className="bg-white rounded-3xl shadow-2xl flex flex-col flex-1 max-w-6xl w-full mx-auto overflow-hidden">
            {/* Toolbar */}
            <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-[#F8FAFC]">
              <div>
                <h3 className="font-bold text-sm sm:text-base text-[#0F172A]">
                  Pratinjau Cetak Kertas A4 ({printOrientation === 'portrait' ? 'Potret 210×297 mm' : 'Lanskap 297×210 mm'})
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Klik <strong>Download PDF (A4)</strong> untuk menyimpan file PDF instan, atau <strong>Cetak Printer</strong> untuk membuka dialog cetak.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 bg-slate-200/80 p-1 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setPrintOrientation('portrait')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer ${
                      printOrientation === 'portrait' ? 'bg-white text-[#2563EB] shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    A4 Potret
                  </button>
                  <button
                    type="button"
                    onClick={() => setPrintOrientation('landscape')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer ${
                      printOrientation === 'landscape' ? 'bg-white text-[#2563EB] shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    A4 Lanskap
                  </button>
                </div>

                <label className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={showTeacherSignature}
                    onChange={(e) => setShowTeacherSignature(e.target.checked)}
                    className="w-3.5 h-3.5 accent-blue-600"
                  />
                  <span>TTD Wali Kelas</span>
                </label>

                <button
                  type="button"
                  onClick={() => void handleDownloadPdf()}
                  disabled={generatingPdf}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1.5 shadow-sm cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-4 h-4" />
                  <span>{generatingPdf ? 'Membuat PDF...' : 'Download PDF (A4)'}</span>
                </button>

                <button
                  type="button"
                  onClick={handlePrintDialog}
                  className="px-4 py-2 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold flex items-center gap-1.5 shadow-sm cursor-pointer whitespace-nowrap"
                >
                  <Printer className="w-4 h-4" />
                  <span>Cetak Printer</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowPrintPreview(false)}
                  className="w-9 h-9 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-600 flex items-center justify-center cursor-pointer"
                  aria-label="Tutup pratinjau"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {pdfNotice && (
              <div className="px-5 py-2 bg-sky-50 border-b border-sky-200 text-xs font-medium text-sky-900">
                {pdfNotice}
              </div>
            )}

            {/* Single-scroll A4 Sheet Preview (auto-sized height to prevent double scrollbar) */}
            <div className="flex-1 bg-slate-200/80 overflow-auto p-4 sm:p-6 flex justify-center items-start">
              <div
                className="bg-white shadow-[0_18px_45px_rgba(15,23,42,0.2)] rounded-sm overflow-hidden shrink-0"
                style={{
                  width: printOrientation === 'portrait' ? '210mm' : '297mm',
                }}
              >
                <iframe
                  title="Pratinjau Laporan A4"
                  srcDoc={previewHtml}
                  scrolling="no"
                  onLoad={(e) => {
                    const frame = e.currentTarget;
                    const doc = frame.contentDocument;
                    if (doc?.body) {
                      const h = Math.max(
                        doc.body.scrollHeight,
                        doc.documentElement.scrollHeight,
                        printOrientation === 'portrait' ? 1123 : 794,
                      );
                      setPreviewFrameHeight(h + 24);
                    }
                  }}
                  className="w-full border-0 block"
                  style={{ height: `${previewFrameHeight}px` }}
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
