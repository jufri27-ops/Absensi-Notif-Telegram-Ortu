interface VercelReq {
  method?: string;
  body?: Record<string, unknown> | string;
}

interface VercelRes {
  status: (code: number) => VercelRes;
  json: (data: unknown) => unknown;
  setHeader: (name: string, value: string) => void;
}

function parseBody(raw: VercelReq['body']): Record<string, unknown> {
  if (!raw) return {};
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
  return raw;
}

export default async function handler(req: VercelReq, res: VercelRes) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
  }

  try {
    const body = parseBody(req.body);
    const botToken = String(body.botToken || '').trim();
    if (!botToken) {
      return res.status(400).json({ ok: false, error: 'Bot Token Telegram wajib diisi.' });
    }

    const response = await fetch(
      `https://api.telegram.org/bot${encodeURIComponent(botToken)}/getUpdates?limit=100`,
    );
    const data = (await response.json()) as {
      ok?: boolean;
      description?: string;
      result?: Array<{
        message?: { chat?: { id: number; type?: string; first_name?: string; last_name?: string; title?: string; username?: string }; text?: string; date?: number };
        edited_message?: { chat?: { id: number; type?: string; first_name?: string; last_name?: string; title?: string; username?: string }; text?: string; date?: number };
        channel_post?: { chat?: { id: number; type?: string; first_name?: string; last_name?: string; title?: string; username?: string }; text?: string; date?: number };
        my_chat_member?: { chat?: { id: number; type?: string; first_name?: string; last_name?: string; title?: string; username?: string }; date?: number };
        callback_query?: { message?: { chat?: { id: number; type?: string; first_name?: string; last_name?: string; title?: string; username?: string }; text?: string; date?: number } };
      }>;
    };

    if (!response.ok || !data.ok) {
      const desc = String(data.description || '');
      const lower = desc.toLowerCase();
      if (lower.includes('unauthorized')) {
        return res.status(400).json({
          ok: false,
          errorCode: 'unauthorized',
          error: 'Bot Token tidak valid atau sudah dicabut oleh @BotFather. Periksa kembali token Anda.',
        });
      }
      if (lower.includes("can't use getupdates method while webhook is active")) {
        return res.status(400).json({
          ok: false,
          errorCode: 'webhook_active',
          error:
            'Bot sedang menggunakan mode Webhook sehingga daftar pesan terbaru tidak dapat dibaca langsung lewat getUpdates.',
        });
      }
      return res.status(400).json({
        ok: false,
        error: desc || 'Gagal membaca daftar Chat ID dari Telegram.',
      });
    }

    const chatMap = new Map<
      string,
      { chatId: string; type: string; name: string; username?: string; lastMessage?: string; date: number }
    >();

    for (const upd of data.result || []) {
      const msg = upd.message || upd.edited_message || upd.channel_post || upd.callback_query?.message;
      const chat = msg?.chat || upd.my_chat_member?.chat;
      if (!chat || chat.id === undefined || chat.id === null) continue;
      const chatId = String(chat.id);
      const displayName =
        chat.title ||
        [chat.first_name, chat.last_name].filter(Boolean).join(' ') ||
        (chat.username ? `@${chat.username}` : `Chat ${chatId}`);
      const ts = msg?.date || upd.my_chat_member?.date || 0;
      const prev = chatMap.get(chatId);
      if (!prev || ts >= prev.date) {
        chatMap.set(chatId, {
          chatId,
          type: chat.type || 'private',
          name: displayName,
          username: chat.username ? `@${chat.username}` : undefined,
          lastMessage: msg?.text ? msg.text.slice(0, 60) : prev?.lastMessage,
          date: ts,
        });
      }
    }

    const chats = Array.from(chatMap.values()).sort((a, b) => b.date - a.date);
    return res.status(200).json({ ok: true, chats });
  } catch (error) {
    return res.status(500).json({
      ok: false,
      error: error instanceof Error ? error.message : 'Gagal membaca daftar Chat ID dari Telegram.',
    });
  }
}
