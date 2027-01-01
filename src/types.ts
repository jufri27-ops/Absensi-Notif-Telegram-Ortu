export type UserRole = 'admin' | 'guru' | 'pos' | 'kepsek' | 'ortu';

export type CodeMode = 'qr' | 'barcode' | 'both';

export type AttendanceStatus = 'Hadir' | 'Hadir Terlambat' | 'Ijin' | 'Sakit' | 'Alfa';

export type TemplateKey = 'Hadir' | 'Hadir Terlambat' | 'Pulang' | 'Ijin' | 'Sakit' | 'Alfa';

export type LeaveType = 'Ijin' | 'Sakit' | 'Kepentingan Keluarga';

export type LeaveStatus = 'Menunggu' | 'Disetujui' | 'Ditolak';

export type ReportPeriod =
  | 'harian'
  | 'mingguan'
  | 'bulanan'
  | 'semester1'
  | 'semester2'
  | 'tahunan';

export interface UserAccount {
  id: string;
  username: string;
  password: string;
  name: string;
  nip?: string;
  role: UserRole;
  assignedClass?: string; // '1' | '2' | '3' | '4' | '5' | '6' for guru
  studentId?: string; // for ortu
  active: boolean;
}

export interface Student {
  id: string;
  nis: string;
  name: string;
  kelas: string; // '1'..'6'
  gender: 'L' | 'P';
  parentName: string;
  telegramChatId: string; // ID / No Bot Telegram orang tua
  codeMode: CodeMode;
  photoUrl?: string;
  cardThemeIndex?: number;
  createdAt: string;
  status?: 'aktif' | 'alumni';
  graduatedAt?: string;
  graduatedFromClass?: string;
  lastPromotionStatus?: 'naik' | 'tidak_naik';
}

export interface AttendanceRecord {
  id: string;
  studentId: string;
  nis: string;
  studentName: string;
  kelas: string;
  date: string; // YYYY-MM-DD
  timeIn: string; // HH:mm:ss
  timeOut: string; // HH:mm:ss or ''
  status: AttendanceStatus;
  scanMethod: 'QR 2D' | 'Barcode 1D' | 'USB/Bluetooth' | 'Manual' | 'Surat Ortu';
  note?: string;
  timestamp: number;
}

export interface TelegramLog {
  id: string;
  studentId: string;
  studentName: string;
  kelas: string;
  chatId: string;
  statusType: AttendanceStatus;
  message: string;
  deliveryStatus: 'Terkirim' | 'Simulasi' | 'Gagal';
  sentAt: string; // HH:mm:ss
  date: string; // YYYY-MM-DD
}

export interface LeaveRequest {
  id: string;
  studentId: string;
  nis: string;
  studentName: string;
  kelas: string;
  parentName: string;
  type: LeaveType;
  startDate: string;
  endDate: string;
  reason: string;
  letterBody: string;
  status: LeaveStatus;
  createdAt: string;
  reviewedBy?: string;
}

export interface SchoolProfile {
  name: string;
  address: string;
  principalName: string;
  principalNip: string;
  npsn: string;
  website: string;
  phone: string;
  whatsapp: string;
  telegram?: string;
  logoUrl: string;
  signatureUrl: string;
}

export interface ScheduleSettings {
  checkInStart: string; // HH:mm
  lateCutoff: string; // HH:mm
  checkOutStart: string; // HH:mm
  activeScanMode: 'auto' | 'masuk' | 'pulang';
}

export interface TelegramSettings {
  botToken: string;
  botUsername: string;
  autoSend: boolean;
  sendOnMasuk: boolean;
  sendOnPulang: boolean;
  sendOnLeaveApproval: boolean;
  scheduleMasuk: string;
  schedulePulang: string;
  scheduleRecap: string;
  scheduleAlfa: string;
}

export interface MessageTemplate {
  key: TemplateKey;
  title: string;
  emoji: string;
  accentColor: string;
  body: string;
}

export type EducationLevel = 'SD / MI' | 'SMP / MTs' | 'SMA / MA' | 'SMK';

export interface AcademicYearItem {
  id: string;
  label: string; // e.g. '2026/2027'
  semester: 'Ganjil' | 'Genap';
  active: boolean;
}

export interface GradeLevelItem {
  id: string;
  order: number; // 1..12
  name: string; // e.g. 'Kelas 6 (VI)'
  level: EducationLevel;
  isFinal: boolean;
}

export interface MajorItem {
  id: string;
  code: string; // e.g. 'RPL', 'TKJ'
  name: string;
  active: boolean;
}

export interface ClassroomItem {
  id: string;
  academicYearId: string;
  gradeLevelId: string;
  majorId: string; // '' means UMUM / Tanpa Jurusan
  name: string; // e.g. 'VI', 'VII-A', 'X TJKT'
  teacherId: string; // UserAccount.id with role === 'guru' or ''
  room: string;
  active: boolean;
}

export interface AcademicConfig {
  academicYears: AcademicYearItem[];
  gradeLevels: GradeLevelItem[];
  majors: MajorItem[];
  classrooms: ClassroomItem[];
}

export interface AppState {
  users: UserAccount[];
  parentAccounts?: UserAccount[];
  students: Student[];
  attendance: AttendanceRecord[];
  telegramLogs: TelegramLog[];
  leaveRequests: LeaveRequest[];
  profile: SchoolProfile;
  schedule: ScheduleSettings;
  telegram: TelegramSettings;
  templates: Record<TemplateKey, MessageTemplate>;
  academic?: AcademicConfig;
}

export type NavSection =
  | 'dashboard'
  | 'scanner'
  | 'academic'
  | 'students'
  | 'reports'
  | 'idcards'
  | 'leaves'
  | 'security'
  | 'settings'
  | 'appsscript';

export const CLASS_LIST = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'] as const;

export const CARD_THEMES = [
  {
    name: 'Ocean Cyber',
    headerBg: 'linear-gradient(135deg, #0284C7 0%, #2563EB 55%, #4F46E5 100%)',
    footerBg: 'linear-gradient(90deg, #06B6D4 0%, #3B82F6 100%)',
    accent: '#0284C7',
    badgeBg: '#E0F2FE',
    badgeText: '#0369A1',
  },
  {
    name: 'Sunset Coral',
    headerBg: 'linear-gradient(135deg, #F97316 0%, #EF4444 55%, #EC4899 100%)',
    footerBg: 'linear-gradient(90deg, #FB923C 0%, #F43F5E 100%)',
    accent: '#EA580C',
    badgeBg: '#FFEDD5',
    badgeText: '#C2410C',
  },
  {
    name: 'Emerald Spark',
    headerBg: 'linear-gradient(135deg, #059669 0%, #10B981 55%, #06B6D4 100%)',
    footerBg: 'linear-gradient(90deg, #10B981 0%, #14B8A6 100%)',
    accent: '#059669',
    badgeBg: '#D1FAE5',
    badgeText: '#047857',
  },
  {
    name: 'Prism Violet',
    headerBg: 'linear-gradient(135deg, #6366F1 0%, #8B5CF6 55%, #D946EF 100%)',
    footerBg: 'linear-gradient(90deg, #7C3AED 0%, #EC4899 100%)',
    accent: '#7C3AED',
    badgeBg: '#EDE9FE',
    badgeText: '#6D28D9',
  },
  {
    name: 'Solar Lime',
    headerBg: 'linear-gradient(135deg, #0EA5E9 0%, #22C55E 55%, #EAB308 100%)',
    footerBg: 'linear-gradient(90deg, #22C55E 0%, #0EA5E9 100%)',
    accent: '#16A34A',
    badgeBg: '#DCFCE7',
    badgeText: '#15803D',
  },
  {
    name: 'Berry Neo',
    headerBg: 'linear-gradient(135deg, #E11D48 0%, #9333EA 55%, #3B82F6 100%)',
    footerBg: 'linear-gradient(90deg, #F43F5E 0%, #8B5CF6 100%)',
    accent: '#DB2777',
    badgeBg: '#FCE7F3',
    badgeText: '#BE185D',
  },
];
