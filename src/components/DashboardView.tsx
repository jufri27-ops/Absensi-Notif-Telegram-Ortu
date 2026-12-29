import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Send,
  TrendingDown,
  TrendingUp,
  Users,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AppState,
  CLASS_LIST,
  NavSection,
  UserAccount,
} from '../types';
import { formatIndoDate, formatLocalDate, getInitials } from '../data/seedData';

interface DashboardViewProps {
  state: AppState;
  currentUser: UserAccount;
  searchQuery: string;
  onNavigate: (section: NavSection) => void;
}

const MiniBars: React.FC<{ color: string; heights: number[] }> = ({ color, heights }) => (
  <svg width="46" height="30" viewBox="0 0 46 30" fill="none" aria-hidden="true">
    {heights.map((h, i) => (
      <rect
        key={i}
        x={i * 8}
        y={30 - h}
        width="5"
        height={h}
        rx="2.5"
        fill={color}
        opacity={0.45 + (i % 3) * 0.25}
      />
    ))}
  </svg>
);

const CLASS_COLORS = [
  '#2563EB', '#6366F1', '#8B5CF6', '#10B981', '#F59E0B', '#0EA5E9',
  '#EC4899', '#14B8A6', '#F97316', '#3B82F6', '#84CC16', '#6D28D9',
];

export const DashboardView: React.FC<DashboardViewProps> = ({
  state,
  currentUser,
  searchQuery,
  onNavigate,
}) => {
  const [chartRange, setChartRange] = useState<'7' | '30' | 'all'>('7');

  const today = formatLocalDate();

  // Filter data based on role permissions (active students only)
  const visibleStudents = useMemo(() => {
    const active = state.students.filter((s) => s.status !== 'alumni');
    if (currentUser.role === 'guru' && currentUser.assignedClass) {
      return active.filter((s) => s.kelas === currentUser.assignedClass);
    }
    if (currentUser.role === 'ortu' && currentUser.studentId) {
      return active.filter((s) => s.id === currentUser.studentId);
    }
    return active;
  }, [state.students, currentUser]);

  const visibleAttendance = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return state.attendance.filter((r) => {
      if (currentUser.role === 'guru' && currentUser.assignedClass && r.kelas !== currentUser.assignedClass) {
        return false;
      }
      if (currentUser.role === 'ortu' && currentUser.studentId && r.studentId !== currentUser.studentId) {
        return false;
      }
      if (q) {
        const match =
          r.studentName.toLowerCase().includes(q) ||
          r.nis.toLowerCase().includes(q) ||
          `kelas ${r.kelas}`.includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [state.attendance, currentUser, searchQuery]);

  const rangeFilteredAttendance = useMemo(() => {
    if (chartRange === 'all') return visibleAttendance;
    const days = chartRange === '7' ? 7 : 30;
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - (days - 1));
    const cutoffStr = formatLocalDate(cutoff);
    return visibleAttendance.filter((r) => r.date >= cutoffStr);
  }, [visibleAttendance, chartRange]);

  const stats = useMemo(() => {
    const totalRecords = rangeFilteredAttendance.length;
    const hadir = rangeFilteredAttendance.filter((r) => r.status === 'Hadir').length;
    const terlambat = rangeFilteredAttendance.filter((r) => r.status === 'Hadir Terlambat').length;
    const ijinSakitAlfa = rangeFilteredAttendance.filter(
      (r) => r.status === 'Ijin' || r.status === 'Sakit' || r.status === 'Alfa',
    ).length;
    const pendingLeaves = state.leaveRequests.filter((lv) => {
      if (lv.status !== 'Menunggu') return false;
      if (currentUser.role === 'guru' && currentUser.assignedClass) return lv.kelas === currentUser.assignedClass;
      if (currentUser.role === 'ortu' && currentUser.studentId) return lv.studentId === currentUser.studentId;
      return true;
    }).length;
    const onTimePct = totalRecords > 0 ? Math.round((hadir / totalRecords) * 100) : 100;
    return { totalRecords, hadir, terlambat, ijinSakitAlfa, pendingLeaves, onTimePct };
  }, [rangeFilteredAttendance, state.leaveRequests, currentUser]);

  const classChartData = useMemo(() => {
    return CLASS_LIST.map((kls) => {
      const rows = rangeFilteredAttendance.filter((r) => r.kelas === kls);
      const onTime = rows.filter((r) => r.status === 'Hadir').length;
      const total = rows.length;
      const pct = total > 0 ? Math.round((onTime / total) * 100) : 0;
      return {
        name: `Kelas ${kls}`,
        shortName: `Kls ${kls}`,
        kelas: kls,
        hadir: onTime,
        terlambat: rows.filter((r) => r.status === 'Hadir Terlambat').length,
        total,
        pct,
      };
    });
  }, [rangeFilteredAttendance]);

  const recentAttendance = useMemo(() => {
    return [...visibleAttendance].sort((a, b) => b.timestamp - a.timestamp).slice(0, 5);
  }, [visibleAttendance]);

  const recentTelegram = useMemo(() => {
    const allowedIds = new Set(visibleStudents.map((s) => s.id));
    return state.telegramLogs.filter((l) => allowedIds.has(l.studentId)).slice(0, 5);
  }, [state.telegramLogs, visibleStudents]);

  const donutData = [
    { name: 'Hadir', value: stats.hadir, color: '#10B981' },
    { name: 'Terlambat', value: stats.terlambat, color: '#F59E0B' },
    { name: 'Ijin/Sakit/Alfa', value: stats.ijinSakitAlfa, color: '#EF4444' },
  ].filter((d) => d.value > 0);

  const heroTitle =
    currentUser.role === 'ortu'
      ? `Pantau Kehadiran ${visibleStudents[0]?.name || 'Ananda'}`
      : currentUser.role === 'guru'
      ? `Dasbor Wali Kelas ${currentUser.assignedClass}`
      : currentUser.role === 'kepsek'
      ? 'Monitor Presensi Kepala Sekolah'
      : 'Kelola Presensi & Notifikasi Telegram';

  return (
    <div className="space-y-6">
      {/* Hero Banner matching reference screenshot */}
      <section className="rounded-3xl bg-gradient-to-r from-[#586DF8] via-[#6673FA] to-[#7D84FC] px-7 py-7 lg:px-10 lg:py-8 text-white shadow-[0_18px_40px_-14px_rgba(88,109,248,0.45)] flex flex-col lg:flex-row items-center justify-between gap-6 overflow-hidden">
        <div className="max-w-xl">
          <h1 className="text-3xl lg:text-[34px] font-bold leading-[1.18] tracking-tight" style={{ textWrap: 'balance' }}>
            {heroTitle}
          </h1>
          <p className="mt-3 text-sm text-indigo-50/95 leading-relaxed">
            {state.profile.name} · {formatIndoDate(today)} · Rekap masuk dan pulang otomatis terhubung langsung ke Telegram orang tua siswa.
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="px-5 py-2.5 rounded-full bg-white text-[#2563EB] hover:bg-blue-50 font-semibold text-sm shadow-sm flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Lihat Laporan</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            {(currentUser.role === 'admin' || currentUser.role === 'pos') && (
              <button
                type="button"
                onClick={() => onNavigate('scanner')}
                className="px-5 py-2.5 rounded-full bg-white/15 hover:bg-white/25 border border-white/35 text-white font-semibold text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Buka Pos Scanner
              </button>
            )}
            {currentUser.role === 'ortu' && (
              <button
                type="button"
                onClick={() => onNavigate('leaves')}
                className="px-5 py-2.5 rounded-full bg-white/15 hover:bg-white/25 border border-white/35 text-white font-semibold text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Ajukan Surat Ijin/Sakit
              </button>
            )}
          </div>
        </div>

        <div className="w-full lg:w-[340px] shrink-0 rounded-2xl overflow-hidden shadow-[0_14px_30px_rgba(30,41,99,0.28)] border border-white/25 bg-white/10">
          <img
            src="/src/assets/images/hero_telegram_attendance_1798384790449.jpg"
            alt="Kartu siswa QR dan notifikasi Telegram orang tua"
            referrerPolicy="no-referrer"
            className="w-full h-44 lg:h-48 object-cover"
          />
        </div>
      </section>

      {/* 4 KPI Cards Row */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
        <div className="bg-white rounded-3xl p-5 shadow-[0_8px_24px_-10px_rgba(15,23,42,0.08)] flex flex-col justify-between min-h-[148px]">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#2563EB] text-white flex items-center justify-center shadow-md shadow-blue-500/25 shrink-0">
              <Users className="w-5 h-5" />
            </div>
            <span className="text-sm font-medium text-slate-500">Total Siswa Aktif</span>
          </div>
          <div className="mt-4 flex items-end justify-between gap-2">
            <div>
              <div className="text-3xl font-bold text-[#0F172A] tabular-nums leading-none">
                {visibleStudents.length}
              </div>
              <div className="mt-2 flex items-center gap-1 text-xs font-semibold text-emerald-600">
                <TrendingUp className="w-3.5 h-3.5 shrink-0" />
                <span>{currentUser.role === 'guru' ? `Kelas ${currentUser.assignedClass}` : currentUser.role === 'ortu' ? `NIS ${visibleStudents[0]?.nis || '-'}` : '12 Kelas Lengkap'}</span>
              </div>
            </div>
            <MiniBars color="#2563EB" heights={[10, 16, 12, 22, 26, 30]} />
          </div>
        </div>

        <div className="bg-white rounded-3xl p-5 shadow-[0_8px_24px_-10px_rgba(15,23,42,0.08)] flex flex-col justify-between min-h-[148px]">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#10B981] text-white flex items-center justify-center shadow-md shadow-emerald-500/25 shrink-0">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <span className="text-sm font-medium text-slate-500">Hadir Tepat Waktu</span>
          </div>
          <div className="mt-4 flex items-end justify-between gap-2">
            <div>
              <div className="text-3xl font-bold text-[#0F172A] tabular-nums leading-none">
                {stats.hadir}
              </div>
              <div className="mt-2 flex items-center gap-1 text-xs font-semibold text-emerald-600">
                <TrendingUp className="w-3.5 h-3.5 shrink-0" />
                <span className="tabular-nums">{stats.onTimePct}% dari total rekam</span>
              </div>
            </div>
            <MiniBars color="#10B981" heights={[14, 20, 26, 18, 28, 24]} />
          </div>
        </div>

        <div className="bg-white rounded-3xl p-5 shadow-[0_8px_24px_-10px_rgba(15,23,42,0.08)] flex flex-col justify-between min-h-[148px]">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#8B5CF6] text-white flex items-center justify-center shadow-md shadow-violet-500/25 shrink-0">
              <Clock className="w-5 h-5" />
            </div>
            <span className="text-sm font-medium text-slate-500">Hadir Terlambat</span>
          </div>
          <div className="mt-4 flex items-end justify-between gap-2">
            <div>
              <div className="text-3xl font-bold text-[#0F172A] tabular-nums leading-none">
                {stats.terlambat}
              </div>
              <div className="mt-2 flex items-center gap-1 text-xs font-semibold text-amber-600">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span className="tabular-nums">Batas {state.schedule.lateCutoff} WIB</span>
              </div>
            </div>
            <MiniBars color="#8B5CF6" heights={[8, 16, 10, 20, 14, 8]} />
          </div>
        </div>

        <div className="bg-white rounded-3xl p-5 shadow-[0_8px_24px_-10px_rgba(15,23,42,0.08)] flex flex-col justify-between min-h-[148px]">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#F43F5E] text-white flex items-center justify-center shadow-md shadow-rose-500/25 shrink-0">
              <AlertCircle className="w-5 h-5" />
            </div>
            <span className="text-sm font-medium text-slate-500">Ijin, Sakit & Alfa</span>
          </div>
          <div className="mt-4 flex items-end justify-between gap-2">
            <div>
              <div className="text-3xl font-bold text-[#0F172A] tabular-nums leading-none">
                {stats.ijinSakitAlfa}
              </div>
              <div className="mt-2 flex items-center gap-1 text-xs font-semibold text-rose-600">
                <TrendingDown className="w-3.5 h-3.5 shrink-0" />
                <span className="tabular-nums">{stats.pendingLeaves} surat menunggu</span>
              </div>
            </div>
            <MiniBars color="#F43F5E" heights={[10, 18, 12, 22, 10, 8]} />
          </div>
        </div>
      </section>

      {/* Row 2: Class Attendance Bar Chart + Recent Attendance */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        <div className="xl:col-span-7 bg-white rounded-3xl p-6 shadow-[0_8px_24px_-10px_rgba(15,23,42,0.08)] flex flex-col">
          <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
            <div>
              <h2 className="text-lg font-bold text-[#0F172A]">Ringkasan Kehadiran per Kelas</h2>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-2xl font-bold text-[#0F172A] tabular-nums">{stats.totalRecords}</span>
                <span className="text-xs font-semibold text-emerald-600">total catatan kehadiran</span>
              </div>
            </div>
            <div className="flex items-center gap-1 bg-[#F1F5F9] p-1 rounded-xl">
              {([
                { id: '7', label: '7 Hari' },
                { id: '30', label: '30 Hari' },
                { id: 'all', label: 'Semua' },
              ] as const).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setChartRange(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                    chartRange === tab.id
                      ? 'bg-white text-[#2563EB] shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 min-h-[240px]">
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={classChartData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                <XAxis
                  dataKey="name"
                  tick={{ fill: '#64748B', fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: '#64748B', fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: '#F1F5F9' }}
                  contentStyle={{
                    borderRadius: '14px',
                    border: '1px solid #E2E8F0',
                    boxShadow: '0 10px 25px -10px rgba(15,23,42,0.12)',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="hadir" name="Hadir Tepat Waktu" fill="#3B82F6" radius={[8, 8, 0, 0]} maxBarSize={28} />
                <Bar dataKey="terlambat" name="Terlambat" fill="#F59E0B" radius={[8, 8, 0, 0]} maxBarSize={28} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="xl:col-span-5 bg-white rounded-3xl p-6 shadow-[0_8px_24px_-10px_rgba(15,23,42,0.08)] flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-bold text-[#0F172A]">Presensi Terbaru</h2>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="text-xs font-semibold text-[#2563EB] hover:underline whitespace-nowrap cursor-pointer"
            >
              Lihat Semua
            </button>
          </div>

          <div className="divide-y divide-slate-100 flex-1">
            {recentAttendance.length === 0 ? (
              <div className="py-12 text-center text-sm text-slate-400">
                Belum ada catatan presensi yang sesuai pencarian.
              </div>
            ) : (
              recentAttendance.map((rec) => {
                const statusClass =
                  rec.status === 'Hadir'
                    ? 'text-emerald-700'
                    : rec.status === 'Hadir Terlambat'
                    ? 'text-amber-700'
                    : 'text-rose-700';
                return (
                  <div key={rec.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-full bg-[#EEF2FF] text-[#2563EB] font-bold text-xs flex items-center justify-center shrink-0">
                        {getInitials(rec.studentName)}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#0F172A] truncate">
                          {rec.studentName}
                        </div>
                        <div className="text-xs text-slate-500 truncate tabular-nums">
                          Kelas {rec.kelas} · {rec.nis} · {rec.scanMethod}
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className={`text-xs font-semibold ${statusClass}`}>{rec.status}</div>
                      <div className="text-[11px] text-slate-400 font-mono tabular-nums mt-0.5">
                        {rec.timeIn !== '-' ? rec.timeIn : rec.date}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </section>

      {/* Row 3: 3-column split matching screenshot */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Disiplin per Kelas */}
        <div className="bg-white rounded-3xl p-6 shadow-[0_8px_24px_-10px_rgba(15,23,42,0.08)]">
          <div className="flex items-center justify-between mb-5">
            <h2 className="text-lg font-bold text-[#0F172A]">Disiplin per Kelas</h2>
            <span className="text-xs text-slate-400 font-medium">Tepat waktu</span>
          </div>
          <div className="space-y-3.5 max-h-[268px] overflow-y-auto pr-1">
            {classChartData.map((row, idx) => (
              <div key={row.kelas}>
                <div className="flex items-center justify-between text-sm mb-1.5">
                  <span className="font-medium text-slate-700">{row.name}</span>
                  <span className="font-bold text-[#0F172A] tabular-nums">{row.pct}%</span>
                </div>
                <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{ width: `${row.pct}%`, backgroundColor: CLASS_COLORS[idx % CLASS_COLORS.length] }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Notifikasi Telegram Terbaru */}
        <div className="bg-white rounded-3xl p-6 shadow-[0_8px_24px_-10px_rgba(15,23,42,0.08)]">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-bold text-[#0F172A]">Notifikasi Telegram</h2>
            <Send className="w-5 h-5 text-[#0EA5E9]" />
          </div>
          <div className="divide-y divide-slate-100">
            {recentTelegram.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-400">
                Belum ada riwayat notifikasi Telegram.
              </div>
            ) : (
              recentTelegram.map((log) => (
                <div key={log.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#0F172A] truncate">
                      {log.studentName}
                    </div>
                    <div className="text-xs text-slate-500 font-mono truncate tabular-nums">
                      ID {log.chatId} · {log.statusType}
                    </div>
                  </div>
                  <span
                    className={`text-xs font-semibold shrink-0 ${
                      log.deliveryStatus === 'Terkirim'
                        ? 'text-emerald-600'
                        : log.deliveryStatus === 'Simulasi'
                        ? 'text-sky-600'
                        : 'text-rose-600'
                    }`}
                  >
                    {log.deliveryStatus}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Performa Kehadiran Donut */}
        <div className="bg-white rounded-3xl p-6 shadow-[0_8px_24px_-10px_rgba(15,23,42,0.08)] flex flex-col justify-between">
          <h2 className="text-lg font-bold text-[#0F172A] mb-3">Performa Kehadiran</h2>
          <div className="flex items-center gap-4">
            <div className="relative w-32 h-32 shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={donutData.length > 0 ? donutData : [{ name: 'Kosong', value: 1, color: '#E2E8F0' }]}
                    innerRadius={42}
                    outerRadius={58}
                    paddingAngle={2}
                    dataKey="value"
                    stroke="none"
                  >
                    {(donutData.length > 0 ? donutData : [{ name: 'Kosong', value: 1, color: '#E2E8F0' }]).map(
                      (entry, idx) => (
                        <Cell key={idx} fill={entry.color} />
                      ),
                    )}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
              <div className="absolute inset-0 flex items-center justify-center">
                <span className="text-2xl font-bold text-[#0F172A] tabular-nums">{stats.onTimePct}%</span>
              </div>
            </div>
            <div>
              <div className="text-sm font-bold text-[#0F172A]">Hadir Tepat Waktu</div>
              <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
                Persentase kehadiran siswa yang masuk sebelum pukul {state.schedule.lateCutoff} WIB.
              </p>
            </div>
          </div>
          <div className="mt-5 pt-4 border-t border-slate-100 grid grid-cols-3 text-center">
            <div>
              <div className="text-xs text-slate-500">Hadir</div>
              <div className="text-lg font-bold text-emerald-600 tabular-nums">{stats.hadir}</div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Terlambat</div>
              <div className="text-lg font-bold text-amber-500 tabular-nums">{stats.terlambat}</div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Ijin/Alfa</div>
              <div className="text-lg font-bold text-rose-500 tabular-nums">{stats.ijinSakitAlfa}</div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
