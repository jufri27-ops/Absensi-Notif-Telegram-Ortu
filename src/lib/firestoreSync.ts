import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  where,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore';
import {
  AcademicConfig,
  AppState,
  AttendanceRecord,
  CLASS_LIST,
  LeaveRequest,
  MessageTemplate,
  ScheduleSettings,
  SchoolProfile,
  Student,
  TelegramLog,
  TelegramSettings,
  TemplateKey,
  UserAccount,
} from '../types';
import {
  buildParentAccountsFromStudents,
  createDefaultAcademicConfig,
  createInitialState,
  normalizeNis,
} from '../data/seedData';
import { db, handleFirestoreError, OperationType } from './firebase';

const STAFF_ROLES = ['admin', 'guru', 'pos', 'kepsek'] as const;
const ALL_CLASSES = [...CLASS_LIST];
const LEAVE_STATUSES = ['Menunggu', 'Disetujui', 'Ditolak'] as const;
const DELIVERY_STATUSES = ['Terkirim', 'Simulasi', 'Gagal'] as const;
const TEMPLATE_KEYS: TemplateKey[] = [
  'Hadir',
  'Hadir Terlambat',
  'Pulang',
  'Ijin',
  'Sakit',
  'Alfa',
];

function sanitizeDocId(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .slice(0, 128);
  return cleaned || `doc-${Date.now()}`;
}

function clampStr(val: unknown, maxLen: number): string {
  return String(val ?? '').slice(0, maxLen);
}

function isValidTimeHHMM(val: string, fallback: string): string {
  return /^\d{2}:\d{2}$/.test(val) ? val : fallback;
}

function toProfilePayload(profile: SchoolProfile): DocumentData {
  const payload: DocumentData = {
    name: clampStr(profile.name.trim() || 'Sekolah', 120),
    address: clampStr(profile.address, 240),
    principalName: clampStr(profile.principalName, 120),
    principalNip: clampStr(profile.principalNip, 40),
    npsn: clampStr(profile.npsn, 30),
    website: clampStr(profile.website, 200),
    phone: clampStr(profile.phone, 40),
    whatsapp: clampStr(profile.whatsapp, 40),
    updatedAt: serverTimestamp(),
  };
  if (profile.telegram !== undefined) {
    payload.telegram = clampStr(profile.telegram, 60);
  }
  return payload;
}

function toSchedulePayload(schedule: ScheduleSettings): DocumentData {
  return {
    checkInStart: isValidTimeHHMM(schedule.checkInStart, '06:00'),
    lateCutoff: isValidTimeHHMM(schedule.lateCutoff, '07:05'),
    checkOutStart: isValidTimeHHMM(schedule.checkOutStart, '12:30'),
    activeScanMode: ['auto', 'masuk', 'pulang'].includes(schedule.activeScanMode)
      ? schedule.activeScanMode
      : 'auto',
    updatedAt: serverTimestamp(),
  };
}

function toTelegramPayload(telegram: TelegramSettings): DocumentData {
  return {
    botToken: clampStr(telegram.botToken, 200),
    botUsername: clampStr(telegram.botUsername, 80),
    autoSend: Boolean(telegram.autoSend),
    sendOnMasuk: Boolean(telegram.sendOnMasuk),
    sendOnPulang: Boolean(telegram.sendOnPulang),
    sendOnLeaveApproval: Boolean(telegram.sendOnLeaveApproval),
    scheduleMasuk: clampStr(telegram.scheduleMasuk, 10),
    schedulePulang: clampStr(telegram.schedulePulang, 10),
    scheduleRecap: clampStr(telegram.scheduleRecap, 10),
    scheduleAlfa: clampStr(telegram.scheduleAlfa, 10),
    updatedAt: serverTimestamp(),
  };
}

function toTemplatesPayload(templates: Record<TemplateKey, MessageTemplate>): DocumentData {
  const defaults = createInitialState().templates;
  const payload: DocumentData = { updatedAt: serverTimestamp() };
  for (const key of TEMPLATE_KEYS) {
    const fallback = defaults[key];
    const tpl = templates?.[key] || fallback;
    payload[key] = {
      key: clampStr(tpl.key || key, 30),
      title: clampStr(tpl.title || fallback.title, 60),
      emoji: clampStr(tpl.emoji || fallback.emoji, 16),
      accentColor: clampStr(tpl.accentColor || fallback.accentColor, 20),
      body: clampStr(tpl.body ?? fallback.body, 2000),
    };
  }
  return payload;
}

export async function saveTemplatesToCloud(
  templates: Record<TemplateKey, MessageTemplate>,
): Promise<boolean> {
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'school_settings', 'templates'), toTemplatesPayload(templates));
    batch.set(doc(db, 'app_meta', 'bootstrap'), {
      initialized: true,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'school_settings/templates');
  }
}

export async function saveTelegramToCloud(telegram: TelegramSettings): Promise<boolean> {
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'school_settings', 'telegram'), toTelegramPayload(telegram));
    batch.set(doc(db, 'app_meta', 'bootstrap'), {
      initialized: true,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'school_settings/telegram');
  }
}

function toAcademicPayload(academic?: AcademicConfig): DocumentData {
  const safe = academic || createDefaultAcademicConfig();
  return {
    academicYearsJson: clampStr(JSON.stringify(Array.isArray(safe.academicYears) ? safe.academicYears : []), 45000),
    gradeLevelsJson: clampStr(JSON.stringify(Array.isArray(safe.gradeLevels) ? safe.gradeLevels : []), 45000),
    majorsJson: clampStr(JSON.stringify(Array.isArray(safe.majors) ? safe.majors : []), 45000),
    classroomsJson: clampStr(JSON.stringify(Array.isArray(safe.classrooms) ? safe.classrooms : []), 45000),
    updatedAt: serverTimestamp(),
  };
}

function parseJsonArray<T>(raw: unknown, fallback: T[]): T[] {
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : fallback;
  } catch {
    return fallback;
  }
}

function fromAcademicDoc(data: DocumentData, fallback?: AcademicConfig): AcademicConfig {
  const base = fallback || createDefaultAcademicConfig();
  const academicYears = parseJsonArray(data.academicYearsJson, base.academicYears);
  const gradeLevels = parseJsonArray(data.gradeLevelsJson, base.gradeLevels);
  const majors = parseJsonArray(data.majorsJson, base.majors);
  const classrooms = parseJsonArray(data.classroomsJson, base.classrooms);
  return {
    academicYears: academicYears.length > 0 ? academicYears : base.academicYears,
    gradeLevels: gradeLevels.length > 0 ? gradeLevels : base.gradeLevels,
    majors,
    classrooms,
  };
}

export async function saveAcademicToCloud(academic: AcademicConfig): Promise<boolean> {
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'school_settings', 'academic'), toAcademicPayload(academic));
    batch.set(doc(db, 'app_meta', 'bootstrap'), {
      initialized: true,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'school_settings/academic');
  }
}

function toStaffPayload(acc: UserAccount): DocumentData {
  const docId = sanitizeDocId(acc.id);
  const role = STAFF_ROLES.includes(acc.role as (typeof STAFF_ROLES)[number])
    ? acc.role
    : 'guru';
  const payload: DocumentData = {
    id: docId,
    username: clampStr(acc.username.trim(), 80),
    password: clampStr(acc.password.trim(), 120),
    name: clampStr(acc.name.trim() || acc.username.trim(), 120),
    role,
    active: Boolean(acc.active),
    updatedAt: serverTimestamp(),
  };
  if (acc.nip !== undefined) payload.nip = clampStr(acc.nip, 40);
  if (acc.assignedClass !== undefined) payload.assignedClass = clampStr(acc.assignedClass, 10);
  return payload;
}

function toStudentPayload(s: Student): DocumentData {
  const docId = sanitizeDocId(s.id);
  const validKelas = ALL_CLASSES.includes(s.kelas as (typeof ALL_CLASSES)[number]) ? s.kelas : '1';
  const payload: DocumentData = {
    id: docId,
    nis: clampStr(normalizeNis(s.nis), 40),
    name: clampStr(s.name.trim(), 120),
    kelas: validKelas,
    gender: s.gender === 'P' ? 'P' : 'L',
    parentName: clampStr(s.parentName.trim() || 'Orang Tua/Wali', 120),
    telegramChatId: clampStr(s.telegramChatId.trim(), 60),
    codeMode: ['qr', 'barcode', 'both'].includes(s.codeMode) ? s.codeMode : 'both',
    createdAt: clampStr(s.createdAt, 20),
    updatedAt: serverTimestamp(),
  };
  if (typeof s.cardThemeIndex === 'number' && s.cardThemeIndex >= 0 && s.cardThemeIndex <= 20) {
    payload.cardThemeIndex = s.cardThemeIndex;
  }
  if (s.status === 'aktif' || s.status === 'alumni') payload.status = s.status;
  if (s.graduatedAt !== undefined) payload.graduatedAt = clampStr(s.graduatedAt, 20);
  if (s.graduatedFromClass !== undefined) payload.graduatedFromClass = clampStr(s.graduatedFromClass, 10);
  if (s.lastPromotionStatus === 'naik' || s.lastPromotionStatus === 'tidak_naik') {
    payload.lastPromotionStatus = s.lastPromotionStatus;
  }
  return payload;
}

function toAttendancePayload(r: AttendanceRecord): DocumentData {
  const docId = sanitizeDocId(r.id);
  const validKelas = ALL_CLASSES.includes(r.kelas as (typeof ALL_CLASSES)[number]) ? r.kelas : '1';
  const payload: DocumentData = {
    id: docId,
    studentId: clampStr(r.studentId, 128),
    nis: clampStr(normalizeNis(r.nis), 40),
    studentName: clampStr(r.studentName, 120),
    kelas: validKelas,
    date: clampStr(r.date, 20),
    timeIn: clampStr(r.timeIn, 20),
    timeOut: clampStr(r.timeOut, 20),
    status: ['Hadir', 'Hadir Terlambat', 'Ijin', 'Sakit', 'Alfa'].includes(r.status) ? r.status : 'Hadir',
    scanMethod: ['QR 2D', 'Barcode 1D', 'USB/Bluetooth', 'Manual', 'Surat Ortu'].includes(r.scanMethod)
      ? r.scanMethod
      : 'Manual',
    timestamp: typeof r.timestamp === 'number' ? r.timestamp : Date.now(),
    updatedAt: serverTimestamp(),
  };
  if (r.note !== undefined) payload.note = clampStr(r.note, 300);
  return payload;
}

function toLeavePayload(l: LeaveRequest): DocumentData {
  const docId = sanitizeDocId(l.id);
  const validKelas = ALL_CLASSES.includes(l.kelas as (typeof ALL_CLASSES)[number]) ? l.kelas : '1';
  const payload: DocumentData = {
    id: docId,
    studentId: clampStr(l.studentId, 128),
    nis: clampStr(normalizeNis(l.nis), 40),
    studentName: clampStr(l.studentName, 120),
    kelas: validKelas,
    parentName: clampStr(l.parentName, 120),
    type: ['Ijin', 'Sakit', 'Kepentingan Keluarga'].includes(l.type) ? l.type : 'Ijin',
    startDate: clampStr(l.startDate, 20),
    endDate: clampStr(l.endDate, 20),
    reason: clampStr(l.reason, 500),
    letterBody: clampStr(l.letterBody, 4000),
    status: ['Menunggu', 'Disetujui', 'Ditolak'].includes(l.status) ? l.status : 'Menunggu',
    createdAt: clampStr(l.createdAt, 20),
    updatedAt: serverTimestamp(),
  };
  if (l.reviewedBy !== undefined) payload.reviewedBy = clampStr(l.reviewedBy, 120);
  return payload;
}

function toTelegramLogPayload(log: TelegramLog): DocumentData {
  const docId = sanitizeDocId(log.id);
  const validKelas = ALL_CLASSES.includes(log.kelas as (typeof ALL_CLASSES)[number]) ? log.kelas : '1';
  return {
    id: docId,
    studentId: clampStr(log.studentId, 128),
    studentName: clampStr(log.studentName, 120),
    kelas: validKelas,
    chatId: clampStr(log.chatId, 60),
    statusType: ['Hadir', 'Hadir Terlambat', 'Ijin', 'Sakit', 'Alfa'].includes(log.statusType)
      ? log.statusType
      : 'Hadir',
    message: clampStr(log.message, 2000),
    deliveryStatus: ['Terkirim', 'Simulasi', 'Gagal'].includes(log.deliveryStatus)
      ? log.deliveryStatus
      : 'Simulasi',
    sentAt: clampStr(log.sentAt, 20),
    date: clampStr(log.date, 20),
    updatedAt: serverTimestamp(),
  };
}

function fromProfileDoc(data: DocumentData, localProfile: SchoolProfile): SchoolProfile {
  return {
    name: String(data.name || localProfile.name),
    address: String(data.address ?? localProfile.address),
    principalName: String(data.principalName ?? localProfile.principalName),
    principalNip: String(data.principalNip ?? localProfile.principalNip),
    npsn: String(data.npsn ?? localProfile.npsn),
    website: String(data.website ?? localProfile.website),
    phone: String(data.phone ?? localProfile.phone),
    whatsapp: String(data.whatsapp ?? localProfile.whatsapp),
    telegram: data.telegram !== undefined ? String(data.telegram) : localProfile.telegram || '',
    // Keep uploaded base64 logo/signature locally so Firestore docs stay compact
    logoUrl: localProfile.logoUrl || '',
    signatureUrl: localProfile.signatureUrl || '',
  };
}

function fromStaffDoc(data: DocumentData): UserAccount {
  return {
    id: String(data.id),
    username: String(data.username || ''),
    password: String(data.password || ''),
    name: String(data.name || ''),
    ...(data.nip !== undefined ? { nip: String(data.nip) } : {}),
    role: data.role as UserAccount['role'],
    ...(data.assignedClass !== undefined ? { assignedClass: String(data.assignedClass) } : {}),
    active: Boolean(data.active),
  };
}

function fromStudentDoc(data: DocumentData, localPhotoMap: Map<string, string | undefined>): Student {
  const id = String(data.id);
  const localPhoto = localPhotoMap.get(id);
  return {
    id,
    nis: String(data.nis || ''),
    name: String(data.name || ''),
    kelas: String(data.kelas || '1'),
    gender: data.gender === 'P' ? 'P' : 'L',
    parentName: String(data.parentName || 'Orang Tua/Wali'),
    telegramChatId: String(data.telegramChatId || ''),
    codeMode: (['qr', 'barcode', 'both'].includes(data.codeMode) ? data.codeMode : 'both') as Student['codeMode'],
    ...(localPhoto ? { photoUrl: localPhoto } : {}),
    ...(typeof data.cardThemeIndex === 'number' ? { cardThemeIndex: data.cardThemeIndex } : {}),
    createdAt: String(data.createdAt || ''),
    ...(data.status === 'aktif' || data.status === 'alumni' ? { status: data.status } : {}),
    ...(data.graduatedAt !== undefined ? { graduatedAt: String(data.graduatedAt) } : {}),
    ...(data.graduatedFromClass !== undefined ? { graduatedFromClass: String(data.graduatedFromClass) } : {}),
    ...(data.lastPromotionStatus === 'naik' || data.lastPromotionStatus === 'tidak_naik'
      ? { lastPromotionStatus: data.lastPromotionStatus }
      : {}),
  };
}

function fromAttendanceDoc(data: DocumentData): AttendanceRecord {
  return {
    id: String(data.id),
    studentId: String(data.studentId || ''),
    nis: String(data.nis || ''),
    studentName: String(data.studentName || ''),
    kelas: String(data.kelas || '1'),
    date: String(data.date || ''),
    timeIn: String(data.timeIn || ''),
    timeOut: String(data.timeOut || ''),
    status: data.status as AttendanceRecord['status'],
    scanMethod: data.scanMethod as AttendanceRecord['scanMethod'],
    ...(data.note !== undefined ? { note: String(data.note) } : {}),
    timestamp: Number(data.timestamp) || 0,
  };
}

function fromLeaveDoc(data: DocumentData): LeaveRequest {
  return {
    id: String(data.id),
    studentId: String(data.studentId || ''),
    nis: String(data.nis || ''),
    studentName: String(data.studentName || ''),
    kelas: String(data.kelas || '1'),
    parentName: String(data.parentName || ''),
    type: data.type as LeaveRequest['type'],
    startDate: String(data.startDate || ''),
    endDate: String(data.endDate || ''),
    reason: String(data.reason || ''),
    letterBody: String(data.letterBody || ''),
    status: data.status as LeaveRequest['status'],
    createdAt: String(data.createdAt || ''),
    ...(data.reviewedBy !== undefined ? { reviewedBy: String(data.reviewedBy) } : {}),
  };
}

function fromTelegramLogDoc(data: DocumentData): TelegramLog {
  return {
    id: String(data.id),
    studentId: String(data.studentId || ''),
    studentName: String(data.studentName || ''),
    kelas: String(data.kelas || '1'),
    chatId: String(data.chatId || ''),
    statusType: data.statusType as TelegramLog['statusType'],
    message: String(data.message || ''),
    deliveryStatus: data.deliveryStatus as TelegramLog['deliveryStatus'],
    sentAt: String(data.sentAt || ''),
    date: String(data.date || ''),
  };
}

async function commitOpsInChunks(
  ops: Array<(batch: ReturnType<typeof writeBatch>) => void>,
  pathLabel: string,
): Promise<void> {
  const CHUNK_SIZE = 350;
  for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
    const chunk = ops.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    chunk.forEach((fn) => fn(batch));
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, pathLabel);
    }
  }
}

export async function fetchCloudState(localState: AppState): Promise<{
  initialized: boolean;
  state: AppState | null;
}> {
  try {
    const bootstrapSnap = await getDoc(doc(db, 'app_meta', 'bootstrap'));
    if (!bootstrapSnap.exists() || !bootstrapSnap.data()?.initialized) {
      return { initialized: false, state: null };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, 'app_meta/bootstrap');
  }

  const fallback = createInitialState();
  const localPhotoMap = new Map<string, string | undefined>(
    localState.students.map((s) => [s.id, s.photoUrl]),
  );

  try {
    const [
      profileSnap,
      scheduleSnap,
      telegramSnap,
      templatesSnap,
      academicSnap,
      staffSnap,
      studentsSnap,
      attendanceSnap,
      leavesSnap,
      logsSnap,
    ] = await Promise.all([
      getDoc(doc(db, 'app_meta', 'profile')),
      getDoc(doc(db, 'school_settings', 'schedule')),
      getDoc(doc(db, 'school_settings', 'telegram')),
      getDoc(doc(db, 'school_settings', 'templates')),
      getDoc(doc(db, 'school_settings', 'academic')),
      getDocs(query(collection(db, 'staff_accounts'), where('role', 'in', [...STAFF_ROLES]), limit(200))),
      getDocs(query(collection(db, 'students'), where('kelas', 'in', ALL_CLASSES), limit(500))),
      getDocs(query(collection(db, 'attendance'), where('kelas', 'in', ALL_CLASSES), limit(500))),
      getDocs(query(collection(db, 'leave_requests'), where('status', 'in', [...LEAVE_STATUSES]), limit(300))),
      getDocs(query(collection(db, 'telegram_logs'), where('deliveryStatus', 'in', [...DELIVERY_STATUSES]), limit(300))),
    ]);

    const users = staffSnap.docs.map((d) => fromStaffDoc(d.data()));
    const students = studentsSnap.docs.map((d) => fromStudentDoc(d.data(), localPhotoMap));
    const attendance = attendanceSnap.docs
      .map((d) => fromAttendanceDoc(d.data()))
      .sort((a, b) => b.timestamp - a.timestamp);
    const leaveRequests = leavesSnap.docs.map((d) => fromLeaveDoc(d.data()));
    const telegramLogs = logsSnap.docs.map((d) => fromTelegramLogDoc(d.data()));

    const profile = profileSnap.exists()
      ? fromProfileDoc(profileSnap.data(), localState.profile)
      : localState.profile;

    const schedule: ScheduleSettings = scheduleSnap.exists()
      ? {
          checkInStart: String(scheduleSnap.data().checkInStart || fallback.schedule.checkInStart),
          lateCutoff: String(scheduleSnap.data().lateCutoff || fallback.schedule.lateCutoff),
          checkOutStart: String(scheduleSnap.data().checkOutStart || fallback.schedule.checkOutStart),
          activeScanMode: scheduleSnap.data().activeScanMode as ScheduleSettings['activeScanMode'],
        }
      : localState.schedule;

    const telegram: TelegramSettings = telegramSnap.exists()
      ? {
          botToken: String(telegramSnap.data().botToken ?? ''),
          botUsername: String(telegramSnap.data().botUsername ?? fallback.telegram.botUsername),
          autoSend: Boolean(telegramSnap.data().autoSend),
          sendOnMasuk: Boolean(telegramSnap.data().sendOnMasuk),
          sendOnPulang: Boolean(telegramSnap.data().sendOnPulang),
          sendOnLeaveApproval: Boolean(telegramSnap.data().sendOnLeaveApproval),
          scheduleMasuk: String(telegramSnap.data().scheduleMasuk || fallback.telegram.scheduleMasuk),
          schedulePulang: String(telegramSnap.data().schedulePulang || fallback.telegram.schedulePulang),
          scheduleRecap: String(telegramSnap.data().scheduleRecap || fallback.telegram.scheduleRecap),
          scheduleAlfa: String(telegramSnap.data().scheduleAlfa || fallback.telegram.scheduleAlfa),
        }
      : localState.telegram;

    const templates: Record<TemplateKey, MessageTemplate> = templatesSnap.exists()
      ? {
          Hadir: (templatesSnap.data().Hadir as MessageTemplate) || localState.templates.Hadir,
          'Hadir Terlambat':
            (templatesSnap.data()['Hadir Terlambat'] as MessageTemplate) ||
            localState.templates['Hadir Terlambat'],
          Pulang: (templatesSnap.data().Pulang as MessageTemplate) || localState.templates.Pulang,
          Ijin: (templatesSnap.data().Ijin as MessageTemplate) || localState.templates.Ijin,
          Sakit: (templatesSnap.data().Sakit as MessageTemplate) || localState.templates.Sakit,
          Alfa: (templatesSnap.data().Alfa as MessageTemplate) || localState.templates.Alfa,
        }
      : localState.templates;

    const academic: AcademicConfig = academicSnap.exists()
      ? fromAcademicDoc(academicSnap.data(), localState.academic || fallback.academic)
      : localState.academic || fallback.academic || createDefaultAcademicConfig();

    return {
      initialized: true,
      state: {
        users: users.length > 0 ? users : localState.users,
        students,
        parentAccounts: buildParentAccountsFromStudents(students),
        attendance,
        leaveRequests,
        telegramLogs,
        profile,
        schedule,
        telegram,
        templates,
        academic,
      },
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'firestore_full_load');
  }
}

export async function seedCloudFromLocal(state: AppState): Promise<void> {
  const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

  ops.push((b) => b.set(doc(db, 'app_meta', 'profile'), toProfilePayload(state.profile)));
  ops.push((b) => b.set(doc(db, 'school_settings', 'schedule'), toSchedulePayload(state.schedule)));
  ops.push((b) => b.set(doc(db, 'school_settings', 'telegram'), toTelegramPayload(state.telegram)));
  ops.push((b) => b.set(doc(db, 'school_settings', 'templates'), toTemplatesPayload(state.templates)));
  ops.push((b) => b.set(doc(db, 'school_settings', 'academic'), toAcademicPayload(state.academic)));

  for (const acc of state.users) {
    if (!acc.username.trim() || !acc.password.trim()) continue;
    const id = sanitizeDocId(acc.id);
    ops.push((b) => b.set(doc(db, 'staff_accounts', id), toStaffPayload(acc)));
  }

  for (const stu of state.students) {
    if (!normalizeNis(stu.nis) || !stu.name.trim()) continue;
    const id = sanitizeDocId(stu.id);
    ops.push((b) => b.set(doc(db, 'students', id), toStudentPayload(stu)));
  }

  for (const att of state.attendance.slice(0, 300)) {
    const id = sanitizeDocId(att.id);
    ops.push((b) => b.set(doc(db, 'attendance', id), toAttendancePayload(att)));
  }

  for (const lv of state.leaveRequests.slice(0, 150)) {
    const id = sanitizeDocId(lv.id);
    ops.push((b) => b.set(doc(db, 'leave_requests', id), toLeavePayload(lv)));
  }

  for (const lg of state.telegramLogs.slice(0, 150)) {
    const id = sanitizeDocId(lg.id);
    ops.push((b) => b.set(doc(db, 'telegram_logs', id), toTelegramLogPayload(lg)));
  }

  ops.push((b) =>
    b.set(doc(db, 'app_meta', 'bootstrap'), {
      initialized: true,
      updatedAt: serverTimestamp(),
    }),
  );

  await commitOpsInChunks(ops, 'firestore_seed');
}

function stableJsonWithoutPhotos(obj: unknown): string {
  return JSON.stringify(obj, (key, value) => {
    if (key === 'photoUrl' || key === 'logoUrl' || key === 'signatureUrl') return undefined;
    return value;
  });
}

function collectDiffOps<T extends { id: string }>(
  collectionName: string,
  prevList: T[],
  nextList: T[],
  toPayload: (item: T) => DocumentData,
  shouldInclude: (item: T) => boolean = () => true,
): Array<(batch: ReturnType<typeof writeBatch>) => void> {
  const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
  const prevMap = new Map(prevList.map((item) => [sanitizeDocId(item.id), item]));
  const nextMap = new Map(nextList.map((item) => [sanitizeDocId(item.id), item]));

  for (const [id, item] of nextMap) {
    if (!shouldInclude(item)) continue;
    const prevItem = prevMap.get(id);
    if (!prevItem || stableJsonWithoutPhotos(prevItem) !== stableJsonWithoutPhotos(item)) {
      ops.push((b) => b.set(doc(db, collectionName, id), toPayload(item)));
    }
  }

  for (const [id] of prevMap) {
    if (!nextMap.has(id)) {
      ops.push((b) => b.delete(doc(db, collectionName, id)));
    }
  }

  return ops;
}

export async function syncCloudDiff(prev: AppState, next: AppState): Promise<void> {
  const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

  if (stableJsonWithoutPhotos(prev.profile) !== stableJsonWithoutPhotos(next.profile)) {
    ops.push((b) => b.set(doc(db, 'app_meta', 'profile'), toProfilePayload(next.profile)));
  }
  if (JSON.stringify(prev.schedule) !== JSON.stringify(next.schedule)) {
    ops.push((b) => b.set(doc(db, 'school_settings', 'schedule'), toSchedulePayload(next.schedule)));
  }
  if (JSON.stringify(prev.telegram) !== JSON.stringify(next.telegram)) {
    ops.push((b) => b.set(doc(db, 'school_settings', 'telegram'), toTelegramPayload(next.telegram)));
  }
  if (JSON.stringify(prev.templates) !== JSON.stringify(next.templates)) {
    ops.push((b) => b.set(doc(db, 'school_settings', 'templates'), toTemplatesPayload(next.templates)));
  }
  if (JSON.stringify(prev.academic) !== JSON.stringify(next.academic)) {
    ops.push((b) => b.set(doc(db, 'school_settings', 'academic'), toAcademicPayload(next.academic)));
  }

  ops.push(
    ...collectDiffOps(
      'staff_accounts',
      prev.users,
      next.users,
      toStaffPayload,
      (u) => Boolean(u.username.trim() && u.password.trim()),
    ),
  );
  ops.push(
    ...collectDiffOps(
      'students',
      prev.students,
      next.students,
      toStudentPayload,
      (s) => Boolean(normalizeNis(s.nis) && s.name.trim()),
    ),
  );
  ops.push(...collectDiffOps('attendance', prev.attendance, next.attendance, toAttendancePayload));
  ops.push(...collectDiffOps('leave_requests', prev.leaveRequests, next.leaveRequests, toLeavePayload));
  ops.push(...collectDiffOps('telegram_logs', prev.telegramLogs, next.telegramLogs, toTelegramLogPayload));

  if (ops.length === 0) return;

  // Ensure bootstrap sentinel stays marked initialized
  ops.push((b) =>
    b.set(doc(db, 'app_meta', 'bootstrap'), {
      initialized: true,
      updatedAt: serverTimestamp(),
    }),
  );

  await commitOpsInChunks(ops, 'firestore_diff_sync');
}

export function subscribeLiveCloudCollections(
  getLocalState: () => AppState,
  onPatch: (patch: Partial<AppState>) => void,
): () => void {
  const unsubStaff = onSnapshot(
    query(collection(db, 'staff_accounts'), where('role', 'in', [...STAFF_ROLES]), limit(200)),
    (snap) => {
      if (snap.empty) return;
      const users = snap.docs.map((d) => fromStaffDoc(d.data()));
      onPatch({ users });
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'staff_accounts');
    },
  );

  const unsubStudents = onSnapshot(
    query(collection(db, 'students'), where('kelas', 'in', ALL_CLASSES), limit(500)),
    (snap) => {
      const localPhotoMap = new Map<string, string | undefined>(
        getLocalState().students.map((s) => [s.id, s.photoUrl]),
      );
      const students = snap.docs.map((d) => fromStudentDoc(d.data(), localPhotoMap));
      onPatch({
        students,
        parentAccounts: buildParentAccountsFromStudents(students),
      });
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'students');
    },
  );

  const unsubLeaves = onSnapshot(
    query(collection(db, 'leave_requests'), where('status', 'in', [...LEAVE_STATUSES]), limit(300)),
    (snap) => {
      const leaveRequests = snap.docs.map((d) => fromLeaveDoc(d.data()));
      onPatch({ leaveRequests });
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'leave_requests');
    },
  );

  const unsubAttendance = onSnapshot(
    query(collection(db, 'attendance'), where('kelas', 'in', ALL_CLASSES), limit(500)),
    (snap) => {
      const attendance = snap.docs
        .map((d) => fromAttendanceDoc(d.data()))
        .sort((a, b) => b.timestamp - a.timestamp);
      onPatch({ attendance });
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'attendance');
    },
  );

  const unsubProfile = onSnapshot(
    doc(db, 'app_meta', 'profile'),
    (snap) => {
      if (!snap.exists()) return;
      const profile = fromProfileDoc(snap.data(), getLocalState().profile);
      onPatch({ profile });
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, 'app_meta/profile');
    },
  );

  const unsubSchedule = onSnapshot(
    doc(db, 'school_settings', 'schedule'),
    (snap) => {
      if (!snap.exists()) return;
      const data = snap.data();
      const fallback = createInitialState().schedule;
      const schedule: ScheduleSettings = {
        checkInStart: String(data.checkInStart || fallback.checkInStart),
        lateCutoff: String(data.lateCutoff || fallback.lateCutoff),
        checkOutStart: String(data.checkOutStart || fallback.checkOutStart),
        activeScanMode: (['auto', 'masuk', 'pulang'].includes(data.activeScanMode)
          ? data.activeScanMode
          : fallback.activeScanMode) as ScheduleSettings['activeScanMode'],
      };
      onPatch({ schedule });
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, 'school_settings/schedule');
    },
  );

  const unsubTelegram = onSnapshot(
    doc(db, 'school_settings', 'telegram'),
    (snap) => {
      if (!snap.exists()) return;
      const data = snap.data();
      const fallback = createInitialState().telegram;
      const telegram: TelegramSettings = {
        botToken: String(data.botToken ?? ''),
        botUsername: String(data.botUsername ?? fallback.botUsername),
        autoSend: Boolean(data.autoSend),
        sendOnMasuk: Boolean(data.sendOnMasuk),
        sendOnPulang: Boolean(data.sendOnPulang),
        sendOnLeaveApproval: Boolean(data.sendOnLeaveApproval),
        scheduleMasuk: String(data.scheduleMasuk || fallback.scheduleMasuk),
        schedulePulang: String(data.schedulePulang || fallback.schedulePulang),
        scheduleRecap: String(data.scheduleRecap || fallback.scheduleRecap),
        scheduleAlfa: String(data.scheduleAlfa || fallback.scheduleAlfa),
      };
      onPatch({ telegram });
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, 'school_settings/telegram');
    },
  );

  const unsubTemplates = onSnapshot(
    doc(db, 'school_settings', 'templates'),
    (snap) => {
      if (!snap.exists()) return;
      const data = snap.data();
      const defaults = createInitialState().templates;
      const templates: Record<TemplateKey, MessageTemplate> = {
        Hadir: (data.Hadir as MessageTemplate) || defaults.Hadir,
        'Hadir Terlambat': (data['Hadir Terlambat'] as MessageTemplate) || defaults['Hadir Terlambat'],
        Pulang: (data.Pulang as MessageTemplate) || defaults.Pulang,
        Ijin: (data.Ijin as MessageTemplate) || defaults.Ijin,
        Sakit: (data.Sakit as MessageTemplate) || defaults.Sakit,
        Alfa: (data.Alfa as MessageTemplate) || defaults.Alfa,
      };
      onPatch({ templates });
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, 'school_settings/templates');
    },
  );

  const unsubAcademic = onSnapshot(
    doc(db, 'school_settings', 'academic'),
    (snap) => {
      if (!snap.exists()) return;
      const academic = fromAcademicDoc(snap.data(), getLocalState().academic);
      onPatch({ academic });
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, 'school_settings/academic');
    },
  );

  return () => {
    unsubStaff();
    unsubStudents();
    unsubLeaves();
    unsubAttendance();
    unsubProfile();
    unsubSchedule();
    unsubTelegram();
    unsubTemplates();
    unsubAcademic();
  };
}
