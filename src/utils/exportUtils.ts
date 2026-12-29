import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { AttendanceRecord, SchoolProfile, Student } from '../types';
import { formatIndoDate } from '../data/seedData';

export type PageOrientation = 'portrait' | 'landscape';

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
  doc.setFontSize(11.5);
  doc.setTextColor(15, 23, 42);
  const titleUpper = title.toUpperCase();
  doc.text(titleUpper, centerX, y, { align: 'center' });
  const titleW = doc.getTextWidth(titleUpper);
  doc.setLineWidth(0.35);
  doc.line(centerX - titleW / 2, y + 1, centerX + titleW / 2, y + 1);

  y += 5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(subtitle, centerX, y, { align: 'center' });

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

  if (showTeacherSignature) {
    doc.text('Wali Kelas / Petugas Presensi,', leftColCenter, sigY, { align: 'center' });
    doc.text(classLabel, leftColCenter, sigY + 4, { align: 'center' });
    doc.setFont('helvetica', 'bold');
    const tLabel = teacherName.trim() || '( ........................................ )';
    doc.text(tLabel, leftColCenter, sigY + 24, { align: 'center' });
    if (teacherName.trim()) {
      const tW = doc.getTextWidth(tLabel);
      doc.setLineWidth(0.3);
      doc.line(leftColCenter - tW / 2, sigY + 24.8, leftColCenter + tW / 2, sigY + 24.8);
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.text(
      teacherNip.trim() ? `NIP. ${teacherNip.trim()}` : 'NIP. ....................................',
      leftColCenter,
      sigY + 28.5,
      { align: 'center' },
    );
  }

  doc.setFontSize(8.5);
  doc.text(printDate, rightColCenter, sigY, { align: 'center' });
  doc.text(`Mengetahui, Kepala ${profile.name}`, rightColCenter, sigY + 4, { align: 'center' });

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
    doc.addImage(sigImg.dataUrl, 'PNG', rightColCenter - dw / 2, sigY + 6, dw, dh);
  }

  doc.setFont('helvetica', 'bold');
  const pName = profile.principalName;
  doc.text(pName, rightColCenter, sigY + 24, { align: 'center' });
  const pNameW = doc.getTextWidth(pName);
  doc.setLineWidth(0.3);
  doc.line(rightColCenter - pNameW / 2, sigY + 24.8, rightColCenter + pNameW / 2, sigY + 24.8);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(`NIP. ${profile.principalNip}`, rightColCenter, sigY + 28.5, { align: 'center' });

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
          ${
            showTeacherSignature
              ? `
            <p style="margin:0;">Wali Kelas / Petugas Presensi,<br/>${escapeHtml(classLabel)}</p>
            <div class="ttd-space"></div>
            <p class="ttd-name">${teacherName.trim() ? escapeHtml(teacherName.trim()) : '( ........................................ )'}</p>
            <p class="ttd-nip">${teacherNip.trim() ? `NIP. ${escapeHtml(teacherNip.trim())}` : 'NIP. ....................................'}</p>
          `
              : ''
          }
        </div>
        <div class="ttd-col">
          <p style="margin:0;">${escapeHtml(printDate)}<br/>Mengetahui, Kepala ${escapeHtml(profile.name)}</p>
          ${sigHtml}
          <p class="ttd-name">${escapeHtml(profile.principalName)}</p>
          <p class="ttd-nip">NIP. ${escapeHtml(profile.principalNip)}</p>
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
