export const SETUP_GS_CODE = `/**
 * HadirGo TG - Presensi Siswa Notif Telegram Ortu
 * File: Setup.gs
 * Jalankan fungsi setupAwal() satu kali untuk menyiapkan semua Sheet dan data awal.
 */

function setupAwal() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();

  ensureSheet_(ss, 'ProfilSekolah', ['key', 'value'], [
    ['name', 'SDN PADIKE III'],
    ['address', 'Jl. Raya Padike'],
    ['principalName', 'Kepala Sekolah'],
    ['principalNip', '-'],
    ['npsn', '20564321'],
    ['website', ''],
    ['phone', ''],
    ['whatsapp', ''],
    ['telegram', ''],
    ['botToken', ''],
    ['botUsername', '@HadirGoTG_Bot'],
    ['checkInStart', '06:00'],
    ['lateCutoff', '07:05'],
    ['checkOutStart', '12:30'],
  ]);

  ensureSheet_(ss, 'Akun', ['id', 'username', 'password', 'name', 'nip', 'role', 'assignedClass', 'active'], [
    ['u-admin', 'admin', 'admin123', 'Administrator', '', 'admin', '', true],
    ['u-kepsek', 'kepsek', 'kepsek123', 'Kepala Sekolah', '', 'kepsek', '', true],
    ['u-pos', 'pos', 'pos123', 'Petugas Pos Scan', '', 'pos', '', true],
    ['u-guru-1', 'guru1', 'guru123', 'Wali Kelas 1', '', 'guru', '1', true],
  ]);

  ensureSheet_(ss, 'Siswa', ['id', 'nis', 'name', 'kelas', 'gender', 'parentName', 'telegramChatId', 'codeMode', 'status', 'createdAt'], []);

  ensureSheet_(ss, 'Presensi', ['id', 'studentId', 'nis', 'studentName', 'kelas', 'date', 'timeIn', 'timeOut', 'status', 'scanMethod', 'note', 'timestamp'], []);

  ensureSheet_(ss, 'SuratIzin', ['id', 'studentId', 'nis', 'studentName', 'kelas', 'parentName', 'type', 'startDate', 'endDate', 'reason', 'letterBody', 'status', 'createdAt', 'reviewedBy'], []);

  ensureSheet_(ss, 'LogTelegram', ['id', 'studentId', 'studentName', 'kelas', 'chatId', 'statusType', 'message', 'deliveryStatus', 'sentAt', 'date'], []);

  SpreadsheetApp.flush();
  Logger.log('Setup HadirGo TG selesai.');
}

function ensureSheet_(ss, name, headers, rows) {
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
  }
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(headers);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold').setBackground('#162C75').setFontColor('#FFFFFF');
    if (rows && rows.length > 0) {
      sheet.getRange(2, 1, rows.length, headers.length).setValues(rows);
    }
    sheet.setFrozenRows(1);
  }
  return sheet;
}
`;

export const CODE_GS_CODE = `/**
 * HadirGo TG - Presensi Siswa Notif Telegram Ortu
 * File: Code.gs
 * Backend utama Web App Google Apps Script.
 */

function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('HadirGo TG - Presensi Siswa')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function normalizeNis_(value) {
  return String(value || '').replace(/[\\u200B-\\u200D\\uFEFF]/g, '').trim();
}

function readSheetObjects_(sheetName) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(sheetName);
  if (!sheet || sheet.getLastRow() < 2) return [];
  var values = sheet.getDataRange().getValues();
  var headers = values[0];
  var list = [];
  for (var i = 1; i < values.length; i++) {
    var obj = {};
    for (var j = 0; j < headers.length; j++) {
      obj[headers[j]] = values[i][j];
    }
    list.push(obj);
  }
  return list;
}

function getProfil_() {
  var rows = readSheetObjects_('ProfilSekolah');
  var map = {};
  for (var i = 0; i < rows.length; i++) {
    map[rows[i].key] = String(rows[i].value || '');
  }
  return map;
}

function loginUser(role, username, password) {
  var u = normalizeNis_(username);
  var p = normalizeNis_(password);
  if (!u || !p) return { ok: false, message: 'Username dan password wajib diisi.' };

  if (role === 'ortu') {
    var students = readSheetObjects_('Siswa');
    for (var i = 0; i < students.length; i++) {
      var s = students[i];
      if (normalizeNis_(s.nis).toLowerCase() === u.toLowerCase()) {
        if (normalizeNis_(s.nis).toLowerCase() !== p.toLowerCase()) {
          return { ok: false, message: 'Password tidak sesuai. Gunakan NIS siswa sebagai Username & Password.' };
        }
        if (String(s.status || 'aktif') === 'alumni') {
          return { ok: false, message: 'Akun siswa berstatus Alumni dan tidak dapat login.' };
        }
        return {
          ok: true,
          user: {
            id: 'ortu-' + s.id,
            username: normalizeNis_(s.nis),
            name: String(s.parentName || ('Orang Tua ' + s.name)),
            role: 'ortu',
            assignedClass: String(s.kelas),
            studentId: String(s.id),
          },
        };
      }
    }
    return { ok: false, message: 'NIS siswa tidak ditemukan.' };
  }

  var accounts = readSheetObjects_('Akun');
  for (var k = 0; k < accounts.length; k++) {
    var a = accounts[k];
    if (String(a.role) === role && String(a.username).trim() === u && String(a.password).trim() === p) {
      if (a.active === false || String(a.active).toLowerCase() === 'false') {
        return { ok: false, message: 'Akun sedang dinonaktifkan.' };
      }
      return {
        ok: true,
        user: {
          id: String(a.id),
          username: String(a.username),
          name: String(a.name),
          nip: String(a.nip || ''),
          role: String(a.role),
          assignedClass: String(a.assignedClass || ''),
        },
      };
    }
  }
  return { ok: false, message: 'Username atau password tidak sesuai.' };
}

function recordScan(nisInput, method) {
  var nis = normalizeNis_(nisInput);
  var students = readSheetObjects_('Siswa');
  var target = null;
  for (var i = 0; i < students.length; i++) {
    if (normalizeNis_(students[i].nis).toLowerCase() === nis.toLowerCase()) {
      target = students[i];
      break;
    }
  }
  if (!target) return { ok: false, message: 'NIS tidak ditemukan.' };
  if (String(target.status || 'aktif') === 'alumni') {
    return { ok: false, message: 'Siswa berstatus Alumni.' };
  }

  var profil = getProfil_();
  var now = new Date();
  var tz = Session.getScriptTimeZone() || 'Asia/Jakarta';
  var dateStr = Utilities.formatDate(now, tz, 'yyyy-MM-dd');
  var timeStr = Utilities.formatDate(now, tz, 'HH:mm:ss');
  var hhmm = Utilities.formatDate(now, tz, 'HH:mm');
  var status = hhmm > (profil.lateCutoff || '07:05') ? 'Hadir Terlambat' : 'Hadir';

  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Presensi');
  var id = 'att-' + dateStr + '-' + target.id;
  sheet.appendRow([
    id,
    target.id,
    normalizeNis_(target.nis),
    target.name,
    String(target.kelas),
    dateStr,
    timeStr,
    '',
    status,
    method || 'QR 2D',
    '',
    now.getTime(),
  ]);

  var msg = '<b>' + (profil.name || 'HadirGo TG') + '</b>\\n' +
    'PRESENSI MASUK\\n' +
    'Nama: ' + target.name + '\\n' +
    'NIS: ' + normalizeNis_(target.nis) + ' | Kelas ' + target.kelas + '\\n' +
    'Tanggal: ' + dateStr + ' ' + timeStr + ' WIB\\n' +
    'Status: ' + status;

  var sent = sendTelegram_(profil.botToken, String(target.telegramChatId || ''), msg);
  return { ok: true, studentName: target.name, status: status, time: timeStr, telegram: sent };
}

function sendTelegram_(botToken, chatId, message) {
  if (!botToken || !chatId) return 'Simulasi';
  try {
    var url = 'https://api.telegram.org/bot' + encodeURIComponent(botToken) + '/sendMessage';
    var res = UrlFetchApp.fetch(url, {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify({ chat_id: chatId, text: message, parse_mode: 'HTML' }),
      muteHttpExceptions: true,
    });
    var json = JSON.parse(res.getContentText() || '{}');
    return json.ok ? 'Terkirim' : 'Gagal';
  } catch (err) {
    return 'Gagal';
  }
}

function getSummary() {
  var students = readSheetObjects_('Siswa').filter(function (s) {
    return String(s.status || 'aktif') !== 'alumni';
  });
  var tz = Session.getScriptTimeZone() || 'Asia/Jakarta';
  var today = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
  var attendance = readSheetObjects_('Presensi').filter(function (r) {
    return String(r.date) === today;
  });
  return {
    totalStudents: students.length,
    todayScans: attendance.length,
    lateCount: attendance.filter(function (r) { return r.status === 'Hadir Terlambat'; }).length,
  };
}
`;

export const INDEX_HTML_CODE = `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>HadirGo TG - Presensi Siswa</title>
  <style>
    * { box-sizing: border-box; font-family: system-ui, -apple-system, sans-serif; }
    body { margin: 0; background: #F4F7FE; color: #0F172A; display: flex; align-items: center; justify-content: center; min-height: 100vh; padding: 16px; }
    .card { width: 100%; max-width: 440px; background: #FFFFFF; border-radius: 24px; padding: 28px; box-shadow: 0 20px 40px -20px rgba(15,23,42,0.18); }
    h1 { margin: 0 0 6px; font-size: 22px; color: #162C75; }
    p { margin: 0 0 18px; font-size: 13px; color: #64748B; }
    label { display: block; font-size: 12px; font-weight: 600; margin-bottom: 6px; color: #334155; }
    input, select { width: 100%; padding: 11px 14px; border: 1px solid #E2E8F0; border-radius: 12px; margin-bottom: 14px; font-size: 14px; }
    button { width: 100%; padding: 12px; border: none; border-radius: 12px; background: #2563EB; color: #FFF; font-weight: 700; font-size: 14px; cursor: pointer; }
    button:hover { background: #1D4ED8; }
    .msg { margin-top: 12px; padding: 10px 12px; border-radius: 10px; font-size: 13px; display: none; }
    .msg.ok { display: block; background: #ECFDF5; color: #047857; }
    .msg.err { display: block; background: #FEF2F2; color: #B91C1C; }
    .hidden { display: none; }
    .stat { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-bottom: 18px; }
    .stat-box { background: #F8FAFC; border-radius: 12px; padding: 10px; text-align: center; }
    .stat-box strong { display: block; font-size: 20px; color: #162C75; }
    .stat-box span { font-size: 11px; color: #64748B; }
  </style>
</head>
<body>
  <div class="card" id="loginCard">
    <h1>HadirGo TG</h1>
    <p>Presensi Siswa Otomatis &amp; Notifikasi Telegram Orang Tua</p>
    <label for="role">Peran</label>
    <select id="role">
      <option value="admin">Admin</option>
      <option value="guru">Guru</option>
      <option value="pos">Pos Scanner</option>
      <option value="kepsek">Kepala Sekolah</option>
      <option value="ortu">Orang Tua (NIS / NIS)</option>
    </select>
    <label for="username">Username / NIS</label>
    <input id="username" type="text" placeholder="Masukkan username atau NIS" />
    <label for="password">Password / NIS</label>
    <input id="password" type="password" placeholder="Masukkan password atau NIS" />
    <button onclick="doLogin()">Masuk Dashboard</button>
    <div id="loginMsg" class="msg"></div>
  </div>

  <div class="card hidden" id="appCard">
    <h1 id="welcomeTitle">Dashboard</h1>
    <p id="welcomeSub">Siap mencatat presensi siswa.</p>
    <div class="stat">
      <div class="stat-box"><strong id="stTotal">0</strong><span>Siswa</span></div>
      <div class="stat-box"><strong id="stToday">0</strong><span>Scan</span></div>
      <div class="stat-box"><strong id="stLate">0</strong><span>Terlambat</span></div>
    </div>
    <label for="scanNis">Scan / Input NIS Siswa</label>
    <input id="scanNis" type="text" placeholder="Scan QR/Barcode atau ketik NIS" />
    <button onclick="doScan()">Catat Presensi</button>
    <div id="scanMsg" class="msg"></div>
  </div>

  <script>
    function showMsg(elId, text, ok) {
      var el = document.getElementById(elId);
      el.textContent = text;
      el.className = 'msg ' + (ok ? 'ok' : 'err');
    }
    function doLogin() {
      var role = document.getElementById('role').value;
      var u = document.getElementById('username').value;
      var p = document.getElementById('password').value;
      google.script.run.withSuccessHandler(function (res) {
        if (!res || !res.ok) {
          showMsg('loginMsg', (res && res.message) || 'Login gagal.', false);
          return;
        }
        document.getElementById('loginCard').classList.add('hidden');
        document.getElementById('appCard').classList.remove('hidden');
        document.getElementById('welcomeTitle').textContent = res.user.name;
        document.getElementById('welcomeSub').textContent = 'Peran: ' + res.user.role.toUpperCase();
        refreshSummary();
      }).loginUser(role, u, p);
    }
    function refreshSummary() {
      google.script.run.withSuccessHandler(function (s) {
        if (!s) return;
        document.getElementById('stTotal').textContent = s.totalStudents;
        document.getElementById('stToday').textContent = s.todayScans;
        document.getElementById('stLate').textContent = s.lateCount;
      }).getSummary();
    }
    function doScan() {
      var nis = document.getElementById('scanNis').value;
      google.script.run.withSuccessHandler(function (res) {
        if (!res || !res.ok) {
          showMsg('scanMsg', (res && res.message) || 'Gagal mencatat presensi.', false);
          return;
        }
        showMsg('scanMsg', res.studentName + ' - ' + res.status + ' (' + res.time + ') | Telegram: ' + res.telegram, true);
        document.getElementById('scanNis').value = '';
        refreshSummary();
      }).recordScan(nis, 'QR 2D');
    }
  </script>
</body>
</html>
`;
