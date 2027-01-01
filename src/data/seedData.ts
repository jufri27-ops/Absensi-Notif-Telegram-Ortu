import {
  AcademicConfig,
  AppState,
  GradeLevelItem,
  LeaveType,
  MessageTemplate,
  ScheduleSettings,
  SchoolProfile,
  Student,
  TelegramSettings,
  TemplateKey,
  UserAccount,
} from '../types';

export const STORAGE_KEY = 'sihadir_tg_state_v1';

const INDO_DAYS = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const INDO_MONTHS = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

export function formatLocalDate(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatIndoDate(dateStr?: string): string {
  let d: Date;
  if (dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    const [y, m, day] = dateStr.split('-').map(Number);
    d = new Date(y, m - 1, day);
  } else if (dateStr) {
    const parsed = new Date(dateStr);
    d = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  } else {
    d = new Date();
  }
  return `${INDO_DAYS[d.getDay()]}, ${d.getDate()} ${INDO_MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

export function getInitials(name: string): string {
  const cleaned = String(name || '').trim();
  if (!cleaned) return 'HG';
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function normalizeNis(value: string): string {
  return String(value ?? '')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .trim();
}

export function buildParentAccountsFromStudents(students: Student[]): UserAccount[] {
  const accounts: UserAccount[] = [];
  for (const s of students) {
    const cleanNis = normalizeNis(s.nis);
    if (!cleanNis) continue;
    accounts.push({
      id: `ortu-${s.id}`,
      username: cleanNis,
      password: cleanNis,
      name: s.parentName.trim() || `Orang Tua ${s.name}`,
      role: 'ortu',
      assignedClass: s.kelas,
      studentId: s.id,
      active: s.status !== 'alumni',
    });
  }
  return accounts;
}

export function formatTemplateMessage(
  template: MessageTemplate,
  data: {
    nama: string;
    nis: string;
    kelas: string;
    tanggal: string;
    jam: string;
    status: string;
    sekolah: string;
    keterangan?: string;
  },
): string {
  const safeBody = template?.body || '';
  return safeBody
    .replace(/\{nama\}/gi, data.nama)
    .replace(/\{nis\}/gi, data.nis)
    .replace(/\{kelas\}/gi, data.kelas)
    .replace(/\{tanggal\}/gi, formatIndoDate(data.tanggal))
    .replace(/\{jam\}/gi, data.jam)
    .replace(/\{status\}/gi, data.status)
    .replace(/\{sekolah\}/gi, data.sekolah)
    .replace(/\{keterangan\}/gi, data.keterangan || '-');
}

export function generateLeaveLetterBody(params: {
  schoolName: string;
  schoolAddress: string;
  studentName: string;
  nis: string;
  kelas: string;
  parentName: string;
  type: LeaveType;
  startDate: string;
  endDate: string;
  reason: string;
}): string {
  const rangeText =
    params.endDate && params.endDate !== params.startDate
      ? `${formatIndoDate(params.startDate)} s.d. ${formatIndoDate(params.endDate)}`
      : formatIndoDate(params.startDate);
  const alasan = params.reason.trim() || `Keperluan ${params.type.toLowerCase()} siswa.`;

  return [
    `Kepada Yth.`,
    `Kepala Sekolah / Wali Kelas ${params.kelas}`,
    `${params.schoolName}`,
    params.schoolAddress ? params.schoolAddress : '',
    ``,
    `Dengan hormat,`,
    `Saya yang bertanda tangan di bawah ini selaku orang tua/wali murid dari:`,
    ``,
    `Nama Siswa   : ${params.studentName}`,
    `NIS          : ${params.nis}`,
    `Kelas        : Kelas ${params.kelas}`,
    ``,
    `Memberitahukan bahwa pada tanggal ${rangeText}, putra/putri kami tidak dapat mengikuti kegiatan belajar mengajar seperti biasa dikarenakan ${params.type}.`,
    ``,
    `Keterangan   : ${alasan}`,
    ``,
    `Demikian surat permohonan ${params.type.toLowerCase()} ini kami sampaikan. Atas perhatian dan izin yang diberikan, kami ucapkan terima kasih.`,
    ``,
    `Hormat kami,`,
    `Orang Tua / Wali Murid`,
    ``,
    `${params.parentName || 'Orang Tua/Wali'}`,
  ]
    .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
    .join('\n');
}

export function createDefaultTemplates(): Record<TemplateKey, MessageTemplate> {
  return {
    Hadir: {
      key: 'Hadir',
      title: 'Hadir Tepat Waktu',
      emoji: '✅',
      accentColor: '#10B981',
      body:
        '<b>{sekolah}</b>\n' +
        '✅ <b>PRESENSI MASUK</b>\n\n' +
        'Ananda <b>{nama}</b> (NIS: {nis}, Kelas {kelas}) telah tiba di sekolah tepat waktu.\n' +
        '📅 {tanggal}\n' +
        '⏰ {jam} WIB\n' +
        '📌 Status: <b>{status}</b>',
    },
    'Hadir Terlambat': {
      key: 'Hadir Terlambat',
      title: 'Hadir Terlambat',
      emoji: '⚠️',
      accentColor: '#F59E0B',
      body:
        '<b>{sekolah}</b>\n' +
        '⚠️ <b>PRESENSI MASUK (TERLAMBAT)</b>\n\n' +
        'Ananda <b>{nama}</b> (NIS: {nis}, Kelas {kelas}) telah tiba di sekolah melewati batas jam masuk.\n' +
        '📅 {tanggal}\n' +
        '⏰ {jam} WIB\n' +
        '📌 Status: <b>{status}</b>',
    },
    Pulang: {
      key: 'Pulang',
      title: 'Presensi Pulang',
      emoji: '🏠',
      accentColor: '#3B82F6',
      body:
        '<b>{sekolah}</b>\n' +
        '🏠 <b>PRESENSI PULANG</b>\n\n' +
        'Ananda <b>{nama}</b> (NIS: {nis}, Kelas {kelas}) telah melakukan scan pulang dari sekolah.\n' +
        '📅 {tanggal}\n' +
        '⏰ {jam} WIB\n' +
        '📌 Semoga selamat sampai di rumah.',
    },
    Ijin: {
      key: 'Ijin',
      title: 'Izin Disetujui',
      emoji: '📝',
      accentColor: '#6366F1',
      body:
        '<b>{sekolah}</b>\n' +
        '📝 <b>KONFIRMASI IZIN</b>\n\n' +
        'Surat izin untuk Ananda <b>{nama}</b> (NIS: {nis}, Kelas {kelas}) pada {tanggal} telah dicatat.\n' +
        '📌 Status: <b>{status}</b>\n' +
        '💬 Keterangan: {keterangan}',
    },
    Sakit: {
      key: 'Sakit',
      title: 'Keterangan Sakit',
      emoji: '🩺',
      accentColor: '#0EA5E9',
      body:
        '<b>{sekolah}</b>\n' +
        '🩺 <b>KONFIRMASI SAKIT</b>\n\n' +
        'Surat sakit untuk Ananda <b>{nama}</b> (NIS: {nis}, Kelas {kelas}) pada {tanggal} telah diterima sekolah.\n' +
        '📌 Status: <b>{status}</b>\n' +
        '💬 Keterangan: {keterangan}\n\n' +
        'Semoga lekas sembuh.',
    },
    Alfa: {
      key: 'Alfa',
      title: 'Tanpa Keterangan (Alfa)',
      emoji: '🚨',
      accentColor: '#EF4444',
      body:
        '<b>{sekolah}</b>\n' +
        '🚨 <b>PEMBERITAHUAN ALFA</b>\n\n' +
        'Ananda <b>{nama}</b> (NIS: {nis}, Kelas {kelas}) belum tercatat hadir pada {tanggal} tanpa keterangan.\n' +
        'Mohon segera menghubungi pihak sekolah atau wali kelas.',
    },
  };
}

export function createDefaultGradeLevels(): GradeLevelItem[] {
  return [
    { id: 'gl-1', order: 1, name: 'Kelas 1 (I)', level: 'SD / MI', isFinal: false },
    { id: 'gl-2', order: 2, name: 'Kelas 2 (II)', level: 'SD / MI', isFinal: false },
    { id: 'gl-3', order: 3, name: 'Kelas 3 (III)', level: 'SD / MI', isFinal: false },
    { id: 'gl-4', order: 4, name: 'Kelas 4 (IV)', level: 'SD / MI', isFinal: false },
    { id: 'gl-5', order: 5, name: 'Kelas 5 (V)', level: 'SD / MI', isFinal: false },
    { id: 'gl-6', order: 6, name: 'Kelas 6 (VI)', level: 'SD / MI', isFinal: true },
    { id: 'gl-7', order: 7, name: 'Kelas 7 (VII)', level: 'SMP / MTs', isFinal: false },
    { id: 'gl-8', order: 8, name: 'Kelas 8 (VIII)', level: 'SMP / MTs', isFinal: false },
    { id: 'gl-9', order: 9, name: 'Kelas 9 (IX)', level: 'SMP / MTs', isFinal: true },
    { id: 'gl-10', order: 10, name: 'Kelas 10 (X)', level: 'SMA / MA', isFinal: false },
    { id: 'gl-11', order: 11, name: 'Kelas 11 (XI)', level: 'SMA / MA', isFinal: false },
    { id: 'gl-12', order: 12, name: 'Kelas 12 (XII)', level: 'SMA / MA', isFinal: true },
  ];
}

export function createDefaultAcademicConfig(): AcademicConfig {
  return {
    academicYears: [
      { id: 'ta-2027-2028-ganjil', label: '2027/2028', semester: 'Ganjil', active: false },
      { id: 'ta-2026-2027-ganjil', label: '2026/2027', semester: 'Ganjil', active: true },
      { id: 'ta-2025-2026-genap', label: '2025/2026', semester: 'Genap', active: false },
    ],
    gradeLevels: createDefaultGradeLevels(),
    majors: [
      { id: 'mj-akl', code: 'AKL', name: 'Akuntansi dan Keuangan Lembaga', active: true },
      { id: 'mj-ipa', code: 'IPA', name: 'Ilmu Pengetahuan Alam (MIPA)', active: true },
      { id: 'mj-ips', code: 'IPS', name: 'Ilmu Pengetahuan Sosial (IPS)', active: true },
      { id: 'mj-rpl', code: 'RPL', name: 'Rekayasa Perangkat Lunak', active: true },
      { id: 'mj-tkj', code: 'TKJ', name: 'Teknik Komputer dan Jaringan', active: true },
    ],
    classrooms: [],
  };
}

export function createInitialState(): AppState {
  const profile: SchoolProfile = {
    name: 'SDN PADIKE III',
    address: 'Jl. Raya Padike',
    principalName: 'Kepala Sekolah',
    principalNip: '-',
    npsn: '20564321',
    website: '',
    phone: '',
    whatsapp: '',
    telegram: '',
    logoUrl: '',
    signatureUrl: '',
  };

  const schedule: ScheduleSettings = {
    checkInStart: '06:00',
    lateCutoff: '07:05',
    checkOutStart: '12:30',
    activeScanMode: 'auto',
  };

  const telegram: TelegramSettings = {
    botToken: '',
    botUsername: '@HadirGoTG_Bot',
    autoSend: true,
    sendOnMasuk: true,
    sendOnPulang: true,
    sendOnLeaveApproval: true,
    scheduleMasuk: '07:00',
    schedulePulang: '12:30',
    scheduleRecap: '14:00',
    scheduleAlfa: '08:30',
  };

  const users: UserAccount[] = [
    {
      id: 'u-admin',
      username: 'admin',
      password: 'admin123',
      name: 'Administrator',
      nip: '',
      role: 'admin',
      active: true,
    },
    {
      id: 'u-kepsek',
      username: 'kepsek',
      password: 'kepsek123',
      name: 'Kepala Sekolah',
      nip: '',
      role: 'kepsek',
      active: true,
    },
    {
      id: 'u-pos',
      username: 'pos',
      password: 'pos123',
      name: 'Petugas Pos Scan',
      nip: '',
      role: 'pos',
      active: true,
    },
    {
      id: 'u-guru-1',
      username: 'guru1',
      password: 'guru123',
      name: 'Wali Kelas 1',
      nip: '',
      role: 'guru',
      assignedClass: '1',
      active: true,
    },
  ];

  const students: Student[] = [];

  return {
    users,
    parentAccounts: buildParentAccountsFromStudents(students),
    students,
    attendance: [],
    telegramLogs: [],
    leaveRequests: [],
    profile,
    schedule,
    telegram,
    templates: createDefaultTemplates(),
    academic: createDefaultAcademicConfig(),
  };
}

export function mergeLoadedState(parsed: Partial<AppState> | null | undefined): AppState {
  const base = createInitialState();
  if (!parsed || typeof parsed !== 'object') return base;

  const rawStudents = Array.isArray(parsed.students) ? parsed.students : base.students;
  const normalizedStudents: Student[] = rawStudents
    .filter((s): s is Student => Boolean(s && typeof s === 'object' && s.id))
    .map((s) => ({
      ...s,
      nis: normalizeNis(s.nis),
      name: String(s.name || '').trim(),
      kelas: String(s.kelas || '1'),
      gender: s.gender === 'P' ? 'P' : 'L',
      parentName: String(s.parentName || 'Orang Tua/Wali').trim() || 'Orang Tua/Wali',
      telegramChatId: String(s.telegramChatId || '').trim(),
      codeMode: s.codeMode === 'qr' || s.codeMode === 'barcode' || s.codeMode === 'both' ? s.codeMode : 'both',
      createdAt: String(s.createdAt || formatLocalDate()),
    }));

  const rawUsers = Array.isArray(parsed.users) && parsed.users.length > 0 ? parsed.users : base.users;

  const mergedTemplates = { ...base.templates };
  if (parsed.templates && typeof parsed.templates === 'object') {
    for (const key of Object.keys(base.templates) as TemplateKey[]) {
      const candidate = parsed.templates[key];
      if (candidate && typeof candidate === 'object' && typeof candidate.body === 'string') {
        mergedTemplates[key] = { ...base.templates[key], ...candidate, key };
      }
    }
  }

  const mergedProfile: SchoolProfile = {
    ...base.profile,
    ...(parsed.profile && typeof parsed.profile === 'object' ? parsed.profile : {}),
    telegram:
      parsed.profile && typeof parsed.profile === 'object' && parsed.profile.telegram !== undefined
        ? String(parsed.profile.telegram)
        : base.profile.telegram,
  };

  return {
    users: rawUsers,
    students: normalizedStudents,
    parentAccounts: buildParentAccountsFromStudents(normalizedStudents),
    attendance: Array.isArray(parsed.attendance) ? parsed.attendance : [],
    telegramLogs: Array.isArray(parsed.telegramLogs) ? parsed.telegramLogs : [],
    leaveRequests: Array.isArray(parsed.leaveRequests) ? parsed.leaveRequests : [],
    profile: mergedProfile,
    schedule: {
      ...base.schedule,
      ...(parsed.schedule && typeof parsed.schedule === 'object' ? parsed.schedule : {}),
    },
    telegram: {
      ...base.telegram,
      ...(parsed.telegram && typeof parsed.telegram === 'object' ? parsed.telegram : {}),
    },
    templates: mergedTemplates,
    academic:
      parsed.academic && typeof parsed.academic === 'object'
        ? {
            academicYears: Array.isArray(parsed.academic.academicYears) && parsed.academic.academicYears.length > 0
              ? parsed.academic.academicYears
              : base.academic!.academicYears,
            gradeLevels: Array.isArray(parsed.academic.gradeLevels) && parsed.academic.gradeLevels.length > 0
              ? parsed.academic.gradeLevels
              : base.academic!.gradeLevels,
            majors: Array.isArray(parsed.academic.majors)
              ? parsed.academic.majors
              : base.academic!.majors,
            classrooms: Array.isArray(parsed.academic.classrooms)
              ? parsed.academic.classrooms
              : [],
          }
        : base.academic,
  };
}

export function loadAppState(): AppState {
  if (typeof window === 'undefined') return createInitialState();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialState();
    const parsed = JSON.parse(raw) as Partial<AppState>;
    return mergeLoadedState(parsed);
  } catch {
    return createInitialState();
  }
}

export function saveAppState(state: AppState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors safely
  }
}

export async function fetchServerVersion(): Promise<{
  ok: boolean;
  exists: boolean;
  version: number;
  updatedAt: number;
} | null> {
  try {
    const res = await fetch('/api/sync/version', { cache: 'no-store' });
    if (!res.ok) return null;
    return (await res.json()) as {
      ok: boolean;
      exists: boolean;
      version: number;
      updatedAt: number;
    };
  } catch {
    return null;
  }
}

export async function fetchServerState(): Promise<{
  ok: boolean;
  exists: boolean;
  version: number;
  updatedAt: number;
  state: AppState | null;
} | null> {
  try {
    const res = await fetch('/api/state', { cache: 'no-store' });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      ok: boolean;
      exists: boolean;
      version: number;
      updatedAt: number;
      state: Partial<AppState> | null;
    };
    return {
      ...data,
      state: data.exists && data.state ? mergeLoadedState(data.state) : null,
    };
  } catch {
    return null;
  }
}

export async function pushServerState(state: AppState): Promise<{
  ok: boolean;
  version?: number;
  updatedAt?: number;
}> {
  try {
    const res = await fetch('/api/state', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ state }),
    });
    if (!res.ok) return { ok: false };
    return (await res.json()) as { ok: boolean; version?: number; updatedAt?: number };
  } catch {
    return { ok: false };
  }
}
