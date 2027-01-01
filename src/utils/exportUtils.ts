import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { AttendanceRecord, SchoolProfile, Student } from '../types';
import { formatIndoDate } from '../data/seedData';

export type PageOrientation = 'portrait' | 'landscape';

export type AttendanceDayCode = 'H' | 'T' | 'I' | 'S' | 'A' | '-';

export interface MonthlyMatrixRow {
  studentId: string;
  nis: string;
  name: string;
  kelas: string;
  gender: 'L' | 'P';
  days: AttendanceDayCode[]; // index 0 = day 1
  totals: {
    H: number;
    T: number;
    I: number;
    S: number;
    A: number;
  };
}

export interface MonthlyMatrixData {
  year: number;
  month: number; // 1..12
  monthName: string;
  monthLabel: string; // e.g. "Januari 2027"
  daysInMonth: number;
  classHeading: string; // e.g. "KELAS VI" or "SELURUH KELAS"
  titleLine: string; // e.g. "LAPORAN REKAPITULASI KEHADIRAN MURID — KELAS VI (Januari 2027)"
  rows: MonthlyMatrixRow[];
}

const INDO_MONTH_NAMES = [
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

const ROMAN_CLASSES: Record<string, string> = {
  '1': 'I',
  '2': 'II',
  '3': 'III',
  '4': 'IV',
  '5': 'V',
  '6': 'VI',
  '7': 'VII',
  '8': 'VIII',
  '9': 'IX',
  '10': 'X',
  '11': 'XI',
  '12': 'XII',
};

export function toRomanClass(kelas: string): string {
  return ROMAN_CLASSES[String(kelas)] || String(kelas);
}

export function statusToDayCode(status: AttendanceRecord['status']): AttendanceDayCode {
  if (status === 'Hadir') return 'H';
  if (status === 'Hadir Terlambat') return 'T';
  if (status === 'Ijin') return 'I';
  if (status === 'Sakit') return 'S';
  if (status === 'Alfa') return 'A';
  return '-';
}

export function buildMonthlyMatrixData(params: {
  students: Student[];
  records: AttendanceRecord[];
  monthYear: string; // YYYY-MM
  classFilter: string;
  onlyStudentId?: string;
}): MonthlyMatrixData {
  const { students, records, monthYear, classFilter, onlyStudentId } = params;
  const fallbackDate = new Date();
  const match = /^(\d{4})-(\d{2})$/.exec(monthYear || '');
  const year = match ? Number(match[1]) : fallbackDate.getFullYear();
  const month = match ? Math.min(12, Math.max(1, Number(match[2]))) : fallbackDate.getMonth() + 1;
  const daysInMonth = new Date(year, month, 0).getDate();
  const monthName = INDO_MONTH_NAMES[month - 1] || 'Januari';
  const monthLabel = `${monthName} ${year}`;
  const monthPrefix = `${year}-${String(month).padStart(2, '0')}`;

  const classHeading =
    classFilter === 'all' ? 'SELURUH KELAS' : `KELAS ${toRomanClass(classFilter)}`;
  const titleLine = `LAPORAN REKAPITULASI KEHADIRAN MURID — ${classHeading} (${monthLabel})`;

  // Map student info from active students + any student present in this month's records
  const studentMap = new Map<string, { studentId: string; nis: string; name: string; kelas: string; gender: 'L' | 'P' }>();

  for (const s of students) {
    if (s.status === 'alumni') continue;
    if (onlyStudentId && s.id !== onlyStudentId) continue;
    if (classFilter !== 'all' && s.kelas !== classFilter) continue;
    studentMap.set(s.id, {
      studentId: s.id,
      nis: s.nis,
      name: s.name,
      kelas: s.kelas,
      gender: s.gender === 'P' ? 'P' : 'L',
    });
  }

  // Index latest attendance record per (studentId, date)
  const recordByStudentDate = new Map<string, AttendanceRecord>();
  for (const r of records) {
    if (!r.date.startsWith(monthPrefix)) continue;
    if (onlyStudentId && r.studentId !== onlyStudentId) continue;
    if (classFilter !== 'all' && r.kelas !== classFilter) continue;

    if (!studentMap.has(r.studentId)) {
      const matchedStu = students.find((s) => s.id === r.studentId);
      studentMap.set(r.studentId, {
        studentId: r.studentId,
        nis: r.nis,
        name: r.studentName,
        kelas: r.kelas,
        gender: matchedStu?.gender === 'P' ? 'P' : 'L',
      });
    }

    const key = `${r.studentId}__${r.date}`;
    const prev = recordByStudentDate.get(key);
    if (!prev || r.timestamp >= prev.timestamp) {
      recordByStudentDate.set(key, r);
    }
  }

  const orderedStudents = Array.from(studentMap.values()).sort((a, b) => {
    const ka = Number(a.kelas) || 0;
    const kb = Number(b.kelas) || 0;
    if (ka !== kb) return ka - kb;
    return a.name.localeCompare(b.name, 'id', { sensitivity: 'base' });
  });

  const rows: MonthlyMatrixRow[] = orderedStudents.map((stu) => {
    const days: AttendanceDayCode[] = [];
    const totals = { H: 0, T: 0, I: 0, S: 0, A: 0 };

    for (let d = 1; d <= daysInMonth; d += 1) {
      const dateStr = `${monthPrefix}-${String(d).padStart(2, '0')}`;
      const rec = recordByStudentDate.get(`${stu.studentId}__${dateStr}`);
      const code: AttendanceDayCode = rec ? statusToDayCode(rec.status) : '-';
      days.push(code);
      if (code !== '-') {
        totals[code] += 1;
      }
    }

    return {
      ...stu,
      days,
      totals,
    };
  });

  return {
    year,
    month,
    monthName,
    monthLabel,
    daysInMonth,
    classHeading,
    titleLine,
    rows,
  };
}

function getDayCodeColor(code: string): string {
  if (code === 'H') return '#047857';
  if (code === 'T') return '#D97706';
  if (code === 'I') return '#2563EB';
  if (code === 'S') return '#7C3AED';
  if (code === 'A') return '#E11D48';
  return '#64748B';
}

function getDayCodeRgb(code: string): [number, number, number] {
  if (code === 'H') return [4, 120, 87];
  if (code === 'T') return [217, 119, 6];
  if (code === 'I') return [37, 99, 235];
  if (code === 'S') return [124, 58, 237];
  if (code === 'A') return [225, 29, 72];
  return [100, 116, 139];
}

export interface ReportExportParams {
  title: string;
  subtitle: string;
  records: AttendanceRecord[];
  profile: SchoolProfile;
  orientation?: PageOrientation;
  classLabel?: string;
  periodLabel?: string;
  printedBy?: string;
  showTeacherSignature?: boolean;
  teacherName?: string;
  teacherNip?: string;
  filename?: string;
  monthlyMatrix?: MonthlyMatrixData;
}

function escapeHtml(text: string): string {
  return String(text || '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function downloadBlob(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function getStatusColor(status: string): string {
  if (status === 'Hadir') return '#047857';
  if (status === 'Hadir Terlambat') return '#B45309';
  if (status === 'Ijin') return '#1D4ED8';
  if (status === 'Sakit') return '#6D28D9';
  if (status === 'Alfa') return '#BE123C';
  return '#0F172A';
}

function getStatusRgb(status: string): [number, number, number] {
  if (status === 'Hadir') return [4, 120, 87];
  if (status === 'Hadir Terlambat') return [180, 83, 9];
  if (status === 'Ijin') return [29, 78, 216];
  if (status === 'Sakit') return [109, 40, 217];
  if (status === 'Alfa') return [190, 18, 60];
  return [15, 23, 42];
}

/**
 * Normalize an uploaded image data URL into a PNG data URL for jsPDF compatibility.
 */
async function loadImageAsPng(src?: string): Promise<{ dataUrl: string; width: number; height: number } | null> {
  if (!src) return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || 200;
        canvas.height = img.naturalHeight || 200;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(null);
        ctx.drawImage(img, 0, 0);
        resolve({
          dataUrl: canvas.toDataURL('image/png'),
          width: canvas.width,
          height: canvas.height,
        });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/**
 * Generate a real vector A4 PDF file directly in the browser using jsPDF + jspdf-autotable.
 * Works reliably inside sandboxed iframes without popup blockers.
 */
export async function downloadReportPdfA4(params: ReportExportParams): Promise<void> {
  const {
    title,
    subtitle,
    records,
    profile,
    orientation = 'portrait',
    classLabel = '-',
    periodLabel = '-',
    printedBy = 'Administrator Sekolah',
    showTeacherSignature = true,
    teacherName = '',
    teacherNip = '',
    filename = 'laporan-presensi-a4',
    monthlyMatrix,
  } = params;

  const isLandscape = orientation === 'landscape';
  const doc = new jsPDF({
    orientation,
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const marginX = 12;
  const contentW = pageW - marginX * 2;
  const printDate = formatIndoDate();

  // Optional logo & signature loaded cleanly
  const [logoImg, sigImg] = await Promise.all([
    loadImageAsPng(profile.logoUrl),
    loadImageAsPng(profile.signatureUrl),
  ]);

  let y = 11;

  // --- KOP SURAT RESMI ---
  const logoSize = 18;
  if (logoImg) {
    const ratio = logoImg.width / Math.max(logoImg.height, 1);
    const drawW = ratio >= 1 ? logoSize : logoSize * ratio;
    const drawH = ratio >= 1 ? logoSize / ratio : logoSize;
    doc.addImage(
      logoImg.dataUrl,
      'PNG',
      marginX + (logoSize - drawW) / 2,
      y + (logoSize - drawH) / 2,
      drawW,
      drawH,
    );
  } else {
    doc.setFillColor(22, 44, 117);
    doc.roundedRect(marginX, y, logoSize, logoSize, 3, 3, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text('SG', marginX + logoSize / 2, y + 11.2, { align: 'center' });
  }

  const centerX = pageW / 2;
  doc.setTextColor(51, 65, 85);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text('LAPORAN SISTEM PRESENSI SISWA', centerX, y + 3.5, { align: 'center' });

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text(profile.name.toUpperCase(), centerX, y + 9.5, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(51, 65, 85);
  doc.text(profile.address, centerX, y + 13.8, { align: 'center' });

  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  const pdfContactParts = [
    `NPSN: ${profile.npsn}`,
    `Telp: ${profile.phone}`,
    `WA: ${profile.whatsapp}`,
    ...(profile.telegram?.trim() ? [`TG: ${profile.telegram.trim()}`] : []),
    `Web: ${profile.website}`,
  ];
  doc.text(
    pdfContactParts.join('  ·  '),
    centerX,
    y + 17.5,
    { align: 'center' },
  );

  // Double horizontal line under letterhead
  y += 20.5;
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.75);
  doc.line(marginX, y, pageW - marginX, y);
  doc.setLineWidth(0.25);
  doc.line(marginX, y + 1.1, pageW - marginX, y + 1.1);

  // --- JUDUL LAPORAN ---
  y += 7;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(monthlyMatrix ? 10.5 : 11.5);
  doc.setTextColor(15, 23, 42);
  const titleUpper = monthlyMatrix ? monthlyMatrix.titleLine : title.toUpperCase();
  doc.text(titleUpper, centerX, y, { align: 'center' });
  const titleW = doc.getTextWidth(titleUpper);
  if (!monthlyMatrix) {
    doc.setLineWidth(0.35);
    doc.line(centerX - titleW / 2, y + 1, centerX + titleW / 2, y + 1);
  }

  y += 5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(71, 85, 105);
  doc.text(monthlyMatrix ? `${profile.address}${profile.phone ? ` | Telp: ${profile.phone}` : ''}` : subtitle, centerX, y, { align: 'center' });

  if (monthlyMatrix) {
    // --- TABEL MATRIKS PRESENSI BULANAN (1..daysInMonth + H T I S A) ---
    y += 5.5;
    const days = Array.from({ length: monthlyMatrix.daysInMonth }, (_, i) => String(i + 1));
    const totalCols = 4 + monthlyMatrix.daysInMonth + 5;
    const fixedNoW = 6.5;
    const fixedNisW = isLandscape ? 14 : 11;
    const fixedNameW = isLandscape ? 46 : 32;
    const fixedLpW = 6.5;
    const fixedRecapW = isLandscape ? 6.5 : 4.6;
    const remainingW = Math.max(
      contentW - fixedNoW - fixedNisW - fixedNameW - fixedLpW - fixedRecapW * 5,
      monthlyMatrix.daysInMonth * 3,
    );
    const dayColW = remainingW / monthlyMatrix.daysInMonth;

    const matrixHead: Array<Array<string | { content: string; rowSpan?: number; colSpan?: number; styles?: Record<string, unknown> }>> = [
      [
        { content: 'No', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
        { content: 'NIS', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
        { content: 'Nama Murid', rowSpan: 2, styles: { halign: 'left', valign: 'middle' } },
        { content: 'L/P', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
        { content: `Tanggal (${monthlyMatrix.monthLabel})`, colSpan: monthlyMatrix.daysInMonth, styles: { halign: 'center', valign: 'middle' } },
        { content: 'Rekap', colSpan: 5, styles: { halign: 'center', valign: 'middle' } },
      ],
      [
        ...days,
        { content: 'H', styles: { textColor: [4, 120, 87], halign: 'center' } },
        { content: 'T', styles: { textColor: [217, 119, 6], halign: 'center' } },
        { content: 'I', styles: { textColor: [37, 99, 235], halign: 'center' } },
        { content: 'S', styles: { textColor: [124, 58, 237], halign: 'center' } },
        { content: 'A', styles: { textColor: [225, 29, 72], halign: 'center' } },
      ],
    ];

    const matrixBody =
      monthlyMatrix.rows.length > 0
        ? monthlyMatrix.rows.map((row, idx) => [
            String(idx + 1),
            row.nis,
            row.name.toUpperCase(),
            row.gender,
            ...row.days,
            String(row.totals.H),
            String(row.totals.T),
            String(row.totals.I),
            String(row.totals.S),
            String(row.totals.A),
          ])
        : [
            [
              {
                content: 'Belum ada data murid aktif pada kelas yang dipilih.',
                colSpan: totalCols,
                styles: { halign: 'center', fontStyle: 'italic', textColor: [100, 116, 139] },
              },
            ] as unknown as string[],
          ];

    const columnStyles: Record<number, { cellWidth: number; halign?: 'left' | 'center' | 'right'; fontStyle?: 'normal' | 'bold' }> = {
      0: { cellWidth: fixedNoW, halign: 'center' },
      1: { cellWidth: fixedNisW, halign: 'center' },
      2: { cellWidth: fixedNameW, halign: 'left', fontStyle: 'bold' },
      3: { cellWidth: fixedLpW, halign: 'center' },
    };
    for (let i = 0; i < monthlyMatrix.daysInMonth; i += 1) {
      columnStyles[4 + i] = { cellWidth: dayColW, halign: 'center' };
    }
    const recapStart = 4 + monthlyMatrix.daysInMonth;
    for (let i = 0; i < 5; i += 1) {
      columnStyles[recapStart + i] = { cellWidth: fixedRecapW, halign: 'center', fontStyle: 'bold' };
    }

    autoTable(doc, {
      startY: y,
      margin: { left: marginX, right: marginX, bottom: 16 },
      head: matrixHead as never,
      body: matrixBody as never,
      theme: 'grid',
      rowPageBreak: 'avoid',
      styles: {
        font: 'helvetica',
        fontSize: isLandscape ? 6.4 : 5.2,
        cellPadding: { top: 1.5, right: 0.6, bottom: 1.5, left: 0.6 },
        lineColor: [203, 213, 225],
        lineWidth: 0.18,
        textColor: [15, 23, 42],
        valign: 'middle',
      },
      headStyles: {
        fillColor: [248, 250, 252],
        textColor: [15, 23, 42],
        fontStyle: 'bold',
        halign: 'center',
        lineColor: [203, 213, 225],
        lineWidth: 0.2,
        fontSize: isLandscape ? 6.4 : 5.1,
      },
      columnStyles,
      didParseCell: (data) => {
        if (data.section === 'body') {
          const c = data.column.index;
          if (c >= 4 && c < recapStart) {
            const val = String(data.cell.raw || '-');
            data.cell.styles.textColor = getDayCodeRgb(val);
            if (val !== '-') data.cell.styles.fontStyle = 'bold';
          } else if (c === recapStart) {
            data.cell.styles.textColor = [4, 120, 87];
          } else if (c === recapStart + 1) {
            data.cell.styles.textColor = [217, 119, 6];
          } else if (c === recapStart + 2) {
            data.cell.styles.textColor = [37, 99, 235];
          } else if (c === recapStart + 3) {
            data.cell.styles.textColor = [124, 58, 237];
          } else if (c === recapStart + 4) {
            data.cell.styles.textColor = [225, 29, 72];
          }
        }
      },
    });

    const matrixEndY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? y + 20;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(71, 85, 105);
    doc.text(
      'Keterangan:  H = Hadir   ·   T = Terlambat   ·   I = Ijin   ·   S = Sakit   ·   A = Alfa   ·   - = Belum ada catatan presensi',
      marginX,
      matrixEndY + 4.5,
    );
  } else {
    // --- METADATA ---
    y += 6.5;
    doc.setFontSize(8.2);
    doc.setTextColor(15, 23, 42);
    const col2X = marginX + contentW * 0.54;
    doc.setFont('helvetica', 'bold');
    doc.text('Periode', marginX, y);
    doc.text('Tanggal Cetak', col2X, y);
    doc.setFont('helvetica', 'normal');
    doc.text(`: ${periodLabel}`, marginX + 22, y);
    doc.text(`: ${printDate}`, col2X + 24, y);

    y += 4.5;
    doc.setFont('helvetica', 'bold');
    doc.text('Kelas', marginX, y);
    doc.text('Dicetak Oleh', col2X, y);
    doc.setFont('helvetica', 'normal');
    doc.text(`: ${classLabel}`, marginX + 22, y);
    doc.text(`: ${printedBy}`, col2X + 24, y);

    // --- RINGKASAN STATISTIK ---
    y += 4.5;
    const hadir = records.filter((r) => r.status === 'Hadir').length;
    const terlambat = records.filter((r) => r.status === 'Hadir Terlambat').length;
    const ijin = records.filter((r) => r.status === 'Ijin').length;
    const sakit = records.filter((r) => r.status === 'Sakit').length;
    const alfa = records.filter((r) => r.status === 'Alfa').length;
    const pctHadir = records.length > 0 ? Math.round(((hadir + terlambat) / records.length) * 100) : 0;

    const summaryItems: { label: string; value: string; color: [number, number, number] }[] = [
      { label: 'TOTAL DATA', value: String(records.length), color: [15, 23, 42] },
      { label: 'HADIR', value: String(hadir), color: [4, 120, 87] },
      { label: 'TERLAMBAT', value: String(terlambat), color: [180, 83, 9] },
      { label: 'IJIN', value: String(ijin), color: [29, 78, 216] },
      { label: 'SAKIT', value: String(sakit), color: [109, 40, 217] },
      { label: 'ALFA', value: String(alfa), color: [190, 18, 60] },
      { label: 'KEHADIRAN', value: `${pctHadir}%`, color: [22, 44, 117] },
    ];

    const boxW = contentW / summaryItems.length;
    const boxH = 12.5;
    summaryItems.forEach((item, idx) => {
      const x = marginX + idx * boxW;
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.25);
      doc.rect(x, y, boxW, boxH, 'FD');

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.setTextColor(71, 85, 105);
      doc.text(item.label, x + boxW / 2, y + 4.3, { align: 'center' });

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(item.color[0], item.color[1], item.color[2]);
      doc.text(item.value, x + boxW / 2, y + 9.8, { align: 'center' });
    });

    // --- TABEL PRESENSI PRESISI ---
    y += boxH + 4;

    const colFractions = isLandscape
      ? [0.04, 0.11, 0.11, 0.23, 0.08, 0.09, 0.09, 0.13, 0.12]
      : [0.05, 0.12, 0.12, 0.24, 0.08, 0.09, 0.09, 0.12, 0.09];

    const tableRows =
      records.length > 0
        ? records.map((r, idx) => [
            String(idx + 1),
            r.date,
            r.nis,
            r.studentName,
            `Kls ${r.kelas}`,
            r.timeIn || '-',
            r.timeOut || '-',
            r.status,
            r.scanMethod,
          ])
        : [['-', '-', '-', 'Belum ada data presensi pada periode ini.', '-', '-', '-', '-', '-']];

    autoTable(doc, {
      startY: y,
      margin: { left: marginX, right: marginX, bottom: 16 },
      head: [['No', 'Tanggal', 'NIS', 'Nama Siswa', 'Kelas', 'Masuk', 'Pulang', 'Status', 'Metode']],
      body: tableRows,
      theme: 'grid',
      rowPageBreak: 'avoid',
      styles: {
        font: 'helvetica',
        fontSize: isLandscape ? 8 : 7.4,
        cellPadding: { top: 2.1, right: 1.8, bottom: 2.1, left: 1.8 },
        lineColor: [203, 213, 225],
        lineWidth: 0.2,
        textColor: [15, 23, 42],
        valign: 'middle',
        overflow: 'linebreak',
      },
      headStyles: {
        fillColor: [22, 44, 117],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        halign: 'center',
        fontSize: isLandscape ? 8 : 7.5,
        lineColor: [22, 44, 117],
      },
      alternateRowStyles: {
        fillColor: [248, 250, 252],
      },
      columnStyles: {
        0: { cellWidth: contentW * colFractions[0], halign: 'center' },
        1: { cellWidth: contentW * colFractions[1], halign: 'center' },
        2: { cellWidth: contentW * colFractions[2], halign: 'center' },
        3: { cellWidth: contentW * colFractions[3], halign: 'left', fontStyle: 'bold' },
        4: { cellWidth: contentW * colFractions[4], halign: 'center' },
        5: { cellWidth: contentW * colFractions[5], halign: 'center' },
        6: { cellWidth: contentW * colFractions[6], halign: 'center' },
        7: { cellWidth: contentW * colFractions[7], halign: 'center', fontStyle: 'bold' },
        8: { cellWidth: contentW * colFractions[8], halign: 'center' },
      },
      didParseCell: (data) => {
        if (data.section === 'body' && data.column.index === 7) {
          const val = String(data.cell.raw || '');
          data.cell.styles.textColor = getStatusRgb(val);
        }
      },
    });
  }

  // --- BLOK TANDA TANGAN ---
  const finalY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? y + 20;
  let sigY = finalY + 10;
  if (sigY + 34 > pageH - 14) {
    doc.addPage();
    sigY = 20;
  }

  const leftColCenter = marginX + contentW * 0.25;
  const rightColCenter = marginX + contentW * 0.75;

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');

  // Kiri: Kepala Sekolah
  doc.setFontSize(8.5);
  doc.text('Mengetahui,', leftColCenter, sigY, { align: 'center' });
  doc.text(`Kepala ${profile.name}`, leftColCenter, sigY + 4, { align: 'center' });

  if (sigImg) {
    const maxW = 34;
    const maxH = 14;
    const ratio = sigImg.width / Math.max(sigImg.height, 1);
    let dw = maxW;
    let dh = dw / ratio;
    if (dh > maxH) {
      dh = maxH;
      dw = dh * ratio;
    }
    doc.addImage(sigImg.dataUrl, 'PNG', leftColCenter - dw / 2, sigY + 6, dw, dh);
  }

  doc.setFont('helvetica', 'bold');
  const pName = profile.principalName;
  doc.text(pName, leftColCenter, sigY + 24, { align: 'center' });
  const pNameW = doc.getTextWidth(pName);
  doc.setLineWidth(0.3);
  doc.line(leftColCenter - pNameW / 2, sigY + 24.8, leftColCenter + pNameW / 2, sigY + 24.8);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(`NIP. ${profile.principalNip}`, leftColCenter, sigY + 28.5, { align: 'center' });

  // Kanan: Wali Kelas / Petugas Presensi
  if (showTeacherSignature) {
    doc.setFontSize(8.5);
    doc.text(printDate, rightColCenter, sigY, { align: 'center' });
    doc.text(`Wali Kelas / Petugas Presensi (${classLabel})`, rightColCenter, sigY + 4, { align: 'center' });
    doc.setFont('helvetica', 'bold');
    const tLabel = teacherName.trim() || '( ........................................ )';
    doc.text(tLabel, rightColCenter, sigY + 24, { align: 'center' });
    if (teacherName.trim()) {
      const tW = doc.getTextWidth(tLabel);
      doc.setLineWidth(0.3);
      doc.line(rightColCenter - tW / 2, sigY + 24.8, rightColCenter + tW / 2, sigY + 24.8);
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.text(
      teacherNip.trim() ? `NIP. ${teacherNip.trim()}` : 'NIP. ....................................',
      rightColCenter,
      sigY + 28.5,
      { align: 'center' },
    );
  } else {
    doc.setFontSize(8.5);
    doc.text(printDate, rightColCenter, sigY, { align: 'center' });
  }

  // --- FOOTER DI SETIAP HALAMAN ---
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.2);
    doc.line(marginX, pageH - 11, pageW - marginX, pageH - 11);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Dokumen resmi HadirGo TG · Ukuran Kertas A4 (${isLandscape ? 'Lanskap' : 'Potret'}) · ${profile.name}`,
      marginX,
      pageH - 7,
    );
    doc.text(`Halaman ${i} dari ${totalPages}`, pageW - marginX, pageH - 7, { align: 'right' });
  }

  doc.save(`${filename}-${orientation}.pdf`);
}

/**
 * Shared HTML report builder (used for Word/Excel export and A4 HTML Print).
 */
export function buildReportInnerMarkup(params: {
  title: string;
  subtitle: string;
  records: AttendanceRecord[];
  profile: SchoolProfile;
  orientation?: PageOrientation;
  classLabel?: string;
  periodLabel?: string;
  printedBy?: string;
  showTeacherSignature?: boolean;
  teacherName?: string;
  teacherNip?: string;
  monthlyMatrix?: MonthlyMatrixData;
}) {
  const {
    title,
    subtitle,
    records,
    profile,
    orientation = 'portrait',
    classLabel = '-',
    periodLabel = '-',
    printedBy = 'Administrator Sekolah',
    showTeacherSignature = true,
    teacherName = '',
    teacherNip = '',
    monthlyMatrix,
  } = params;

  const isLandscape = orientation === 'landscape';
  const printDate = formatIndoDate();

  const logoHtml = profile.logoUrl
    ? `<img src="${profile.logoUrl}" alt="Logo" class="kop-logo-img" />`
    : `<div class="kop-logo-fallback">SG</div>`;

  const sigHtml = profile.signatureUrl
    ? `<img src="${profile.signatureUrl}" alt="TTD" class="ttd-img" />`
    : `<div class="ttd-space"></div>`;

  const hadir = records.filter((r) => r.status === 'Hadir').length;
  const terlambat = records.filter((r) => r.status === 'Hadir Terlambat').length;
  const ijin = records.filter((r) => r.status === 'Ijin').length;
  const sakit = records.filter((r) => r.status === 'Sakit').length;
  const alfa = records.filter((r) => r.status === 'Alfa').length;
  const pctHadir = records.length > 0 ? Math.round(((hadir + terlambat) / records.length) * 100) : 0;

  const colWidths = isLandscape
    ? ['4%', '11%', '11%', '23%', '8%', '9%', '9%', '13%', '12%']
    : ['5%', '12%', '12%', '24%', '8%', '9%', '9%', '12%', '9%'];

  const rows = records
    .map(
      (r, idx) => `
      <tr>
        <td class="tc num">${idx + 1}</td>
        <td class="tc num">${escapeHtml(r.date)}</td>
        <td class="tc num">${escapeHtml(r.nis)}</td>
        <td class="tl name-cell">${escapeHtml(r.studentName)}</td>
        <td class="tc">Kls ${escapeHtml(r.kelas)}</td>
        <td class="tc num">${escapeHtml(r.timeIn || '-')}</td>
        <td class="tc num">${escapeHtml(r.timeOut || '-')}</td>
        <td class="tc status-cell" style="color:${getStatusColor(r.status)};">${escapeHtml(r.status)}</td>
        <td class="tc method-cell">${escapeHtml(r.scanMethod)}</td>
      </tr>`,
    )
    .join('');

  if (monthlyMatrix) {
    const dayHeaders = Array.from(
      { length: monthlyMatrix.daysInMonth },
      (_, i) => `<th class="m-day">${i + 1}</th>`,
    ).join('');

    const matrixBodyRows = monthlyMatrix.rows
      .map((row, idx) => {
        const dayCells = row.days
          .map(
            (code) =>
              `<td class="tc m-day-cell" style="color:${getDayCodeColor(code)};font-weight:${code === '-' ? '400' : '700'};">${code}</td>`,
          )
          .join('');
        return `
        <tr>
          <td class="tc num">${idx + 1}</td>
          <td class="tc num">${escapeHtml(row.nis)}</td>
          <td class="tl m-name-cell">${escapeHtml(row.name.toUpperCase())}</td>
          <td class="tc">${escapeHtml(row.gender)}</td>
          ${dayCells}
          <td class="tc m-recap" style="color:#047857;">${row.totals.H}</td>
          <td class="tc m-recap" style="color:#D97706;">${row.totals.T}</td>
          <td class="tc m-recap" style="color:#2563EB;">${row.totals.I}</td>
          <td class="tc m-recap" style="color:#7C3AED;">${row.totals.S}</td>
          <td class="tc m-recap" style="color:#E11D48;">${row.totals.A}</td>
        </tr>`;
      })
      .join('');

    const totalCols = 4 + monthlyMatrix.daysInMonth + 5;

    return `
    <div class="a4-sheet ${isLandscape ? 'a4-landscape' : 'a4-portrait'}">
      <div class="kop kop-matrix">
        <div class="kop-side">${logoHtml}</div>
        <div class="kop-center">
          <p class="kop-kicker">Sistem Presensi Siswa · NPSN ${escapeHtml(profile.npsn)}</p>
          <h1 class="kop-name">${escapeHtml(profile.name)}</h1>
          <p class="kop-addr">${escapeHtml(profile.address)}${profile.phone ? ` &nbsp;|&nbsp; Telp: ${escapeHtml(profile.phone)}` : ''}${profile.whatsapp ? ` &nbsp;|&nbsp; WA: ${escapeHtml(profile.whatsapp)}` : ''}${profile.telegram?.trim() ? ` &nbsp;|&nbsp; TG: ${escapeHtml(profile.telegram.trim())}` : ''}</p>
          <p class="matrix-title">${escapeHtml(monthlyMatrix.titleLine)}</p>
        </div>
        <div class="kop-side"></div>
      </div>

      <table class="matrix-data">
        <thead>
          <tr>
            <th rowspan="2" style="width:${isLandscape ? '24px' : '20px'};">No</th>
            <th rowspan="2" style="width:${isLandscape ? '48px' : '38px'};">NIS</th>
            <th rowspan="2" class="tl" style="width:${isLandscape ? '168px' : '116px'};">Nama Murid</th>
            <th rowspan="2" style="width:${isLandscape ? '26px' : '22px'};">L/P</th>
            <th colspan="${monthlyMatrix.daysInMonth}">Tanggal (${escapeHtml(monthlyMatrix.monthLabel)})</th>
            <th colspan="5">Rekap</th>
          </tr>
          <tr>
            ${dayHeaders}
            <th class="m-recap-head" style="color:#047857;">H</th>
            <th class="m-recap-head" style="color:#D97706;">T</th>
            <th class="m-recap-head" style="color:#2563EB;">I</th>
            <th class="m-recap-head" style="color:#7C3AED;">S</th>
            <th class="m-recap-head" style="color:#E11D48;">A</th>
          </tr>
        </thead>
        <tbody>
          ${matrixBodyRows || `<tr><td colspan="${totalCols}" class="empty-row">Belum ada data murid aktif pada kelas yang dipilih.</td></tr>`}
        </tbody>
      </table>

      <div class="matrix-legend">
        <strong>Keterangan:</strong> &nbsp;
        <span style="color:#047857;font-weight:700;">H</span> = Hadir &nbsp;·&nbsp;
        <span style="color:#D97706;font-weight:700;">T</span> = Terlambat &nbsp;·&nbsp;
        <span style="color:#2563EB;font-weight:700;">I</span> = Ijin &nbsp;·&nbsp;
        <span style="color:#7C3AED;font-weight:700;">S</span> = Sakit &nbsp;·&nbsp;
        <span style="color:#E11D48;font-weight:700;">A</span> = Alfa &nbsp;·&nbsp;
        <span style="color:#64748B;">-</span> = Belum ada catatan
      </div>

      <div class="ttd-wrap">
        <div class="ttd-col">
          <p style="margin:0;">Mengetahui,<br/>Kepala ${escapeHtml(profile.name)}</p>
          ${sigHtml}
          <p class="ttd-name">${escapeHtml(profile.principalName)}</p>
          <p class="ttd-nip">NIP. ${escapeHtml(profile.principalNip)}</p>
        </div>
        <div class="ttd-col">
          ${
            showTeacherSignature
              ? `
            <p style="margin:0;">${escapeHtml(printDate)}<br/>Wali Kelas / Petugas Presensi (${escapeHtml(classLabel)})</p>
            <div class="ttd-space"></div>
            <p class="ttd-name">${teacherName.trim() ? escapeHtml(teacherName.trim()) : '( ........................................ )'}</p>
            <p class="ttd-nip">${teacherNip.trim() ? `NIP. ${escapeHtml(teacherNip.trim())}` : 'NIP. ....................................'}</p>
          `
              : `<p style="margin:0;">${escapeHtml(printDate)}</p>`
          }
        </div>
      </div>

      <div class="doc-footer">
        <div class="doc-footer-left">Dokumen resmi dicetak melalui Sistem Presensi HadirGo TG · Ukuran Kertas A4 (${isLandscape ? 'Lanskap' : 'Potret'})</div>
        <div class="doc-footer-right">${escapeHtml(profile.name)} · NPSN ${escapeHtml(profile.npsn)}</div>
      </div>
    </div>
    `;
  }

  return `
    <div class="a4-sheet ${isLandscape ? 'a4-landscape' : 'a4-portrait'}">
      <div class="kop">
        <div class="kop-side">${logoHtml}</div>
        <div class="kop-center">
          <p class="kop-kicker">Laporan Sistem Presensi Siswa</p>
          <h1 class="kop-name">${escapeHtml(profile.name)}</h1>
          <p class="kop-addr">${escapeHtml(profile.address)}</p>
          <p class="kop-contact">NPSN: ${escapeHtml(profile.npsn)} &nbsp;·&nbsp; Telp: ${escapeHtml(profile.phone)} &nbsp;·&nbsp; WA: ${escapeHtml(profile.whatsapp)}${profile.telegram?.trim() ? ` &nbsp;·&nbsp; TG: ${escapeHtml(profile.telegram.trim())}` : ''} &nbsp;·&nbsp; Web: ${escapeHtml(profile.website)}</p>
        </div>
        <div class="kop-side"></div>
      </div>

      <div class="judul">
        <h2>${escapeHtml(title)}</h2>
        <p>${escapeHtml(subtitle)}</p>
      </div>

      <table class="meta-table">
        <tr>
          <td class="meta-label">Periode</td>
          <td class="meta-val">: ${escapeHtml(periodLabel)}</td>
          <td class="meta-label">Tanggal Cetak</td>
          <td class="meta-val">: ${escapeHtml(printDate)}</td>
        </tr>
        <tr>
          <td class="meta-label">Kelas</td>
          <td class="meta-val">: ${escapeHtml(classLabel)}</td>
          <td class="meta-label">Dicetak Oleh</td>
          <td class="meta-val">: ${escapeHtml(printedBy)}</td>
        </tr>
      </table>

      <table class="summary">
        <tr>
          <td><span class="sum-label">Total Data</span><span class="sum-val" style="color:#0F172A;">${records.length}</span></td>
          <td><span class="sum-label">Hadir</span><span class="sum-val" style="color:#047857;">${hadir}</span></td>
          <td><span class="sum-label">Terlambat</span><span class="sum-val" style="color:#B45309;">${terlambat}</span></td>
          <td><span class="sum-label">Ijin</span><span class="sum-val" style="color:#1D4ED8;">${ijin}</span></td>
          <td><span class="sum-label">Sakit</span><span class="sum-val" style="color:#6D28D9;">${sakit}</span></td>
          <td><span class="sum-label">Alfa</span><span class="sum-val" style="color:#BE123C;">${alfa}</span></td>
          <td><span class="sum-label">Kehadiran</span><span class="sum-val" style="color:#162C75;">${pctHadir}%</span></td>
        </tr>
      </table>

      <table class="data">
        <colgroup>
          ${colWidths.map((w) => `<col style="width:${w};" />`).join('')}
        </colgroup>
        <thead>
          <tr>
            <th>No</th>
            <th>Tanggal</th>
            <th>NIS</th>
            <th>Nama Siswa</th>
            <th>Kelas</th>
            <th>Masuk</th>
            <th>Pulang</th>
            <th>Status</th>
            <th>Metode</th>
          </tr>
        </thead>
        <tbody>
          ${rows || '<tr><td colspan="9" class="empty-row">Belum ada data presensi pada periode dan kelas yang dipilih.</td></tr>'}
        </tbody>
      </table>

      <div class="ttd-wrap">
        <div class="ttd-col">
          <p style="margin:0;">Mengetahui,<br/>Kepala ${escapeHtml(profile.name)}</p>
          ${sigHtml}
          <p class="ttd-name">${escapeHtml(profile.principalName)}</p>
          <p class="ttd-nip">NIP. ${escapeHtml(profile.principalNip)}</p>
        </div>
        <div class="ttd-col">
          ${
            showTeacherSignature
              ? `
            <p style="margin:0;">${escapeHtml(printDate)}<br/>Wali Kelas / Petugas Presensi (${escapeHtml(classLabel)})</p>
            <div class="ttd-space"></div>
            <p class="ttd-name">${teacherName.trim() ? escapeHtml(teacherName.trim()) : '( ........................................ )'}</p>
            <p class="ttd-nip">${teacherNip.trim() ? `NIP. ${escapeHtml(teacherNip.trim())}` : 'NIP. ....................................'}</p>
          `
              : `<p style="margin:0;">${escapeHtml(printDate)}</p>`
          }
        </div>
      </div>

      <div class="doc-footer">
        <div class="doc-footer-left">Dokumen resmi dicetak melalui Sistem Presensi HadirGo TG · Ukuran Kertas A4 (${isLandscape ? 'Lanskap' : 'Potret'})</div>
        <div class="doc-footer-right">${escapeHtml(profile.name)} · NPSN ${escapeHtml(profile.npsn)}</div>
      </div>
    </div>
  `;
}

function buildReportStyles(orientation: PageOrientation, scopedPrefix = ''): string {
  const isLandscape = orientation === 'landscape';
  const p = scopedPrefix ? `${scopedPrefix} ` : '';
  return `
    ${p}.a4-sheet {
      width: 100%;
      background: #FFFFFF;
      color: #0F172A;
      font-family: Arial, Helvetica, sans-serif;
      font-size: ${isLandscape ? '9.2pt' : '8.8pt'};
      line-height: 1.35;
      box-sizing: border-box;
    }
    ${p}.a4-sheet * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    ${p}.kop {
      display: table;
      width: 100%;
      border-bottom: 3.5px double #0F172A;
      padding-bottom: 8px;
      margin-bottom: 12px;
    }
    ${p}.kop-side { display: table-cell; width: 68px; vertical-align: middle; text-align: center; }
    ${p}.kop-center { display: table-cell; vertical-align: middle; text-align: center; padding: 0 10px; }
    ${p}.kop-logo-img { width: 58px; height: 58px; object-fit: contain; display: block; margin: 0 auto; }
    ${p}.kop-logo-fallback {
      width: 54px; height: 54px; border-radius: 10px; background: #162C75; color: #FFFFFF;
      font-weight: 800; font-size: 18px; line-height: 54px; text-align: center; margin: 0 auto;
    }
    ${p}.kop-kicker { font-size: 8.2pt; letter-spacing: 0.6px; text-transform: uppercase; color: #334155; margin: 0 0 2px 0; }
    ${p}.kop-name { font-size: 15.5pt; font-weight: 800; text-transform: uppercase; letter-spacing: 0.4px; color: #0F172A; margin: 0; line-height: 1.15; }
    ${p}.kop-addr { font-size: 8.3pt; color: #334155; margin: 3px 0 0 0; }
    ${p}.kop-contact { font-size: 7.8pt; color: #475569; margin: 1px 0 0 0; }
    ${p}.judul { text-align: center; margin: 10px 0 10px 0; }
    ${p}.judul h2 {
      margin: 0; font-size: 12pt; font-weight: 800; text-transform: uppercase;
      letter-spacing: 0.4px; color: #0F172A; text-decoration: underline; text-underline-offset: 3px;
    }
    ${p}.judul p { margin: 3px 0 0 0; font-size: 8.3pt; color: #475569; }
    ${p}.meta-table { width: 100%; border-collapse: collapse; margin-bottom: 9px; font-size: 8.4pt; }
    ${p}.meta-table td { padding: 2px 4px; vertical-align: top; }
    ${p}.meta-label { color: #475569; width: 15%; font-weight: 600; }
    ${p}.meta-val { color: #0F172A; width: 35%; }
    ${p}.summary { width: 100%; border-collapse: collapse; margin-bottom: 10px; table-layout: fixed; }
    ${p}.summary td { border: 0.75pt solid #CBD5E1; padding: 5px 4px; text-align: center; background: #F8FAFC; }
    ${p}.sum-label { display: block; font-size: 7pt; color: #475569; text-transform: uppercase; letter-spacing: 0.3px; }
    ${p}.sum-val { display: block; font-size: 11pt; font-weight: 800; font-variant-numeric: tabular-nums; margin-top: 1px; }
    ${p}table.data { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: ${isLandscape ? '8.4pt' : '7.8pt'}; }
    ${p}table.data thead { display: table-header-group; }
    ${p}table.data th {
      background: #162C75; color: #FFFFFF; border: 0.75pt solid #162C75; padding: 6px 4px;
      font-weight: 700; text-align: center; font-size: ${isLandscape ? '8pt' : '7.5pt'};
    }
    ${p}table.data tbody tr { break-inside: avoid; page-break-inside: avoid; }
    ${p}table.data td { border: 0.6pt solid #CBD5E1; padding: 4.5px 4px; vertical-align: middle; word-wrap: break-word; overflow-wrap: break-word; }
    ${p}table.data tbody tr:nth-child(even) td { background: #F8FAFC; }
    ${p}.tc { text-align: center; }
    ${p}.tl { text-align: left; }
    ${p}.num { font-family: "Courier New", monospace; font-variant-numeric: tabular-nums; white-space: nowrap; }
    ${p}.name-cell { font-weight: 600; color: #0F172A; }
    ${p}.status-cell { font-weight: 700; font-size: ${isLandscape ? '8pt' : '7.3pt'}; }
    ${p}.method-cell { color: #334155; font-size: ${isLandscape ? '7.8pt' : '7.1pt'}; }
    ${p}.empty-row { text-align: center; padding: 18px !important; color: #64748B; font-style: italic; }
    ${p}.ttd-wrap { width: 100%; margin-top: 22px; display: table; table-layout: fixed; break-inside: avoid; page-break-inside: avoid; }
    ${p}.ttd-col { display: table-cell; width: 50%; text-align: center; vertical-align: top; font-size: 8.6pt; padding: 0 12px; }
    ${p}.ttd-img { height: 52px; max-width: 140px; object-fit: contain; display: block; margin: 4px auto; }
    ${p}.ttd-space { height: 52px; }
    ${p}.ttd-name { font-weight: 700; text-decoration: underline; color: #0F172A; margin: 0; }
    ${p}.ttd-nip { font-size: 8pt; color: #334155; margin: 2px 0 0 0; font-variant-numeric: tabular-nums; }
    ${p}.doc-footer {
      margin-top: 16px; padding-top: 6px; border-top: 0.5pt solid #CBD5E1;
      display: table; width: 100%; font-size: 7.2pt; color: #64748B;
    }
    ${p}.doc-footer-left { display: table-cell; text-align: left; }
    ${p}.doc-footer-right { display: table-cell; text-align: right; }
    ${p}.kop-matrix { border-bottom: none; padding-bottom: 4px; margin-bottom: 10px; }
    ${p}.matrix-title { font-size: ${isLandscape ? '10.6pt' : '9.2pt'}; font-weight: 600; color: #0F172A; margin: 6px 0 0 0; }
    ${p}table.matrix-data { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: ${isLandscape ? '6.6pt' : '5.2pt'}; }
    ${p}table.matrix-data thead { display: table-header-group; }
    ${p}table.matrix-data th {
      background: #F8FAFC; color: #0F172A; border: 0.6pt solid #CBD5E1; padding: 3.5px 1.5px;
      font-weight: 700; text-align: center; vertical-align: middle;
    }
    ${p}table.matrix-data th.tl { text-align: left; padding-left: 5px; }
    ${p}table.matrix-data th.m-day { padding: 3px 0.5px; }
    ${p}table.matrix-data th.m-recap-head { width: ${isLandscape ? '22px' : '16px'}; }
    ${p}table.matrix-data tbody tr { break-inside: avoid; page-break-inside: avoid; }
    ${p}table.matrix-data td {
      border: 0.55pt solid #E2E8F0; padding: 3.5px 1.5px; vertical-align: middle; color: #0F172A;
    }
    ${p}table.matrix-data td.m-name-cell {
      padding-left: 5px; padding-right: 4px; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    ${p}table.matrix-data td.m-day-cell { padding: 3px 0.5px; }
    ${p}table.matrix-data td.m-recap { font-weight: 700; font-variant-numeric: tabular-nums; }
    ${p}.matrix-legend { margin-top: 8px; font-size: 7.4pt; color: #475569; }
  `;
}

export function buildReportHtml(params: ReportExportParams & { forWord?: boolean }) {
  const orientation = params.orientation || 'portrait';
  const isLandscape = orientation === 'landscape';
  const forWord = Boolean(params.forWord);
  const styles = buildReportStyles(orientation);
  const inner = buildReportInnerMarkup(params);

  return `<!DOCTYPE html>
<html lang="id" ${forWord ? 'xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"' : ''}>
<head>
<meta charset="UTF-8" />
<title>${escapeHtml(params.title)} — ${escapeHtml(params.profile.name)}</title>
<style>
  @page {
    size: A4 ${orientation};
    margin: ${isLandscape ? '10mm 12mm 12mm 12mm' : '12mm 12mm 14mm 12mm'};
  }
  html, body {
    margin: 0;
    padding: ${forWord ? '10px' : isLandscape ? '10mm 12mm' : '12mm 12mm'};
    background: #FFFFFF;
  }
  ${styles}
</style>
</head>
<body>${inner}</body>
</html>`;
}

/**
 * Trigger the native browser Print Popup using a top-level #sihadir-print-root container
 * so it is NEVER blocked by hidden nested-iframe restrictions.
 */
export function exportReportPDF(params: ReportExportParams) {
  const orientation = params.orientation || 'portrait';
  const isLandscape = orientation === 'landscape';

  let printRoot = document.getElementById('sihadir-print-root');
  if (!printRoot) {
    printRoot = document.createElement('div');
    printRoot.id = 'sihadir-print-root';
    document.body.appendChild(printRoot);
  }

  let styleEl = document.getElementById('sihadir-print-page-style') as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = 'sihadir-print-page-style';
    document.head.appendChild(styleEl);
  }

  styleEl.textContent = `
    @page {
      size: A4 ${orientation};
      margin: ${isLandscape ? '10mm 12mm 12mm 12mm' : '12mm 12mm 14mm 12mm'};
    }
    ${buildReportStyles(orientation, '#sihadir-print-root')}
  `;

  printRoot.innerHTML = buildReportInnerMarkup(params);
  document.body.classList.add('printing-a4-report');

  const cleanup = () => {
    document.body.classList.remove('printing-a4-report');
  };

  window.addEventListener('afterprint', cleanup, { once: true });

  // Wait briefly for logo/signature images to decode, then open native print dialog
  const imgs = Array.from(printRoot.querySelectorAll('img'));
  const startPrint = () => {
    window.focus();
    window.print();
    setTimeout(cleanup, 1500);
  };

  if (imgs.length === 0) {
    setTimeout(startPrint, 80);
    return;
  }

  let done = 0;
  const check = () => {
    done += 1;
    if (done >= imgs.length) setTimeout(startPrint, 80);
  };
  imgs.forEach((img) => {
    if (img.complete) check();
    else {
      img.addEventListener('load', check, { once: true });
      img.addEventListener('error', check, { once: true });
    }
  });
  setTimeout(() => {
    if (document.body.classList.contains('printing-a4-report')) startPrint();
  }, 800);
}

export function exportReportExcel(params: ReportExportParams & { filename: string }) {
  const html = buildReportHtml({ ...params, orientation: 'landscape', forWord: true });
  downloadBlob(`\ufeff${html}`, `${params.filename}.xls`, 'application/vnd.ms-excel;charset=utf-8');
}

export function exportReportWord(params: ReportExportParams & { filename: string }) {
  const html = buildReportHtml({ ...params, forWord: true });
  downloadBlob(`\ufeff${html}`, `${params.filename}.doc`, 'application/msword;charset=utf-8');
}

export function exportIdCardsWord(params: {
  students: Student[];
  qrMap: Record<string, string>;
  barcodeMap: Record<string, string>;
  profile: SchoolProfile;
  orientation: 'portrait' | 'landscape';
}) {
  const { students, qrMap, barcodeMap, profile, orientation } = params;
  const cardWidth = orientation === 'portrait' ? '220px' : '320px';
  const cardsHtml = students
    .map((s) => {
      const qr = qrMap[s.id]
        ? `<img src="${qrMap[s.id]}" style="width:72px;height:72px;" />`
        : '';
      const bar = barcodeMap[s.id]
        ? `<img src="${barcodeMap[s.id]}" style="width:120px;height:36px;object-fit:contain;" />`
        : '';
      return `<div style="display:inline-block;vertical-align:top;width:${cardWidth};margin:8px;border:1px solid #CBD5E1;border-radius:10px;overflow:hidden;font-family:Arial,sans-serif;">
        <div style="background:#2563EB;color:#fff;padding:8px 10px;text-align:center;">
          <div style="font-size:11px;font-weight:bold;">${escapeHtml(profile.name)}</div>
          <div style="font-size:9px;">KARTU PRESENSI SISWA · NPSN ${escapeHtml(profile.npsn)}</div>
        </div>
        <div style="padding:10px;text-align:center;">
          <div style="font-size:12px;font-weight:bold;color:#0F172A;">${escapeHtml(s.name)}</div>
          <div style="font-size:10px;color:#475569;margin-top:2px;">NIS: ${escapeHtml(s.nis)} · Kelas ${escapeHtml(s.kelas)}</div>
          <div style="margin-top:8px;">${qr}</div>
          <div style="margin-top:4px;">${bar}</div>
        </div>
        <div style="background:#0EA5E9;color:#fff;padding:4px 8px;font-size:8px;text-align:center;">
          ${escapeHtml(profile.address)} · Dicetak ${formatIndoDate()}
        </div>
      </div>`;
    })
    .join('');

  const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word">
    <head><meta charset="UTF-8"><title>Kartu Presensi Siswa</title></head>
    <body>${cardsHtml}</body></html>`;
  downloadBlob(`\ufeff${html}`, `kartu-presensi-${orientation}.doc`, 'application/msword;charset=utf-8');
}
