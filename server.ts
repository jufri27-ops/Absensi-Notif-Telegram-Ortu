import express from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '10mb' }));

const DATA_DIR = path.join(__dirname, 'data');
const STORE_FILE = path.join(DATA_DIR, 'hadirgo-store.json');

interface PersistedEnvelope {
  version: number;
  updatedAt: number;
  state: Record<string, unknown>;
}

function readPersistedStore(): PersistedEnvelope | null {
  try {
    if (!fs.existsSync(STORE_FILE)) return null;
    const raw = fs.readFileSync(STORE_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<PersistedEnvelope>;
    if (!parsed || typeof parsed.state !== 'object' || parsed.state === null) {
      return null;
    }
    return {
      version: typeof parsed.version === 'number' ? parsed.version : 1,
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
      state: parsed.state,
    };
  } catch {
    return null;
  }
}

function writePersistedStore(nextState: Record<string, unknown>): PersistedEnvelope {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const current = readPersistedStore();
  const envelope: PersistedEnvelope = {
    version: (current?.version || 0) + 1,
    updatedAt: Date.now(),
    state: nextState,
  };
  const tmpFile = `${STORE_FILE}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(envelope), 'utf8');
  fs.renameSync(tmpFile, STORE_FILE);
  return envelope;
}

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'HadirGo TG' });
});

// Lightweight sync version check for cross-device updates
app.get('/api/sync/version', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const store = readPersistedStore();
  if (!store) {
    return res.json({ ok: true, exists: false, version: 0, updatedAt: 0 });
  }
  return res.json({ ok: true, exists: true, version: store.version, updatedAt: store.updatedAt });
});

// Fetch shared accounts and application data across devices
app.get('/api/state', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const store = readPersistedStore();
  if (!store) {
    return res.json({ ok: true, exists: false, version: 0, updatedAt: 0, state: null });
  }
  return res.json({
    ok: true,
    exists: true,
    version: store.version,
    updatedAt: store.updatedAt,
    state: store.state,
  });
});

// Persist shared accounts and application data across devices
app.put('/api/state', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const incoming = req.body?.state as Record<string, unknown> | undefined;
    if (
      !incoming ||
      typeof incoming !== 'object' ||
      !Array.isArray(incoming.users) ||
      !Array.isArray(incoming.students)
    ) {
      return res.status(400).json({ ok: false, error: 'Format data tidak valid.' });
    }
    const saved = writePersistedStore(incoming);
    return res.json({ ok: true, version: saved.version, updatedAt: saved.updatedAt });
  } catch (error) {
    return res.status(500).json({
      ok: false,
      error: error instanceof Error ? error.message : 'Gagal menyimpan data ke server.',
    });
  }
});

// Proxy Telegram Bot getMe check to avoid browser CORS
app.post('/api/telegram/test', async (req, res) => {
  try {
    const botToken = String(req.body?.botToken || '').trim();
    if (!botToken) {
      return res.status(400).json({ ok: false, error: 'Bot Token Telegram wajib diisi.' });
    }
    const response = await fetch(`https://api.telegram.org/bot${encodeURIComponent(botToken)}/getMe`);
    const data = (await response.json()) as { ok?: boolean; result?: unknown; description?: string };
    if (!response.ok || !data.ok) {
      return res.status(400).json({
        ok: false,
        error: data.description || 'Token Telegram tidak valid atau bot tidak ditemukan.',
      });
    }
    return res.json({ ok: true, result: data.result });
  } catch (error) {
    return res.status(500).json({
      ok: false,
      error: error instanceof Error ? error.message : 'Gagal menghubungi server Telegram.',
    });
  }
});

// Proxy Telegram Bot sendMessage to deliver parent notifications in real time
app.post('/api/telegram/send', async (req, res) => {
  try {
    const botToken = String(req.body?.botToken || '').trim();
    const chatId = String(req.body?.chatId || '').trim();
    const message = String(req.body?.message || '').trim();

    if (!botToken || !chatId || !message) {
      return res.status(400).json({
        ok: false,
        error: 'Bot Token, Chat ID orang tua, dan isi pesan wajib diisi.',
      });
    }

    let response = await fetch(`https://api.telegram.org/bot${encodeURIComponent(botToken)}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: message,
        parse_mode: 'HTML',
      }),
    });

    let data = (await response.json()) as { ok?: boolean; result?: unknown; description?: string };
    if ((!response.ok || !data.ok) && String(data.description || '').toLowerCase().includes('parse entities')) {
      response = await fetch(`https://api.telegram.org/bot${encodeURIComponent(botToken)}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: message,
        }),
      });
      data = (await response.json()) as { ok?: boolean; result?: unknown; description?: string };
    }

    if (!response.ok || !data.ok) {
      return res.status(400).json({
        ok: false,
        error: data.description || 'Pesan gagal dikirim ke Telegram.',
      });
    }
    return res.json({ ok: true, result: data.result });
  } catch (error) {
    return res.status(500).json({
      ok: false,
      error: error instanceof Error ? error.message : 'Terjadi kesalahan saat mengirim pesan Telegram.',
    });
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production' || fs.existsSync(path.join(__dirname, 'dist', 'index.html')) && process.env.npm_lifecycle_event === 'start';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`HadirGo TG server listening on http://localhost:${PORT}`);
  });
}

startServer();
