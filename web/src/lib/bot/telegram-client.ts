/** The Telegram Bot API calls the bot makes. The token is part of every URL: never let it reach a log. */
import type { Button, TgMessage, TgUpdate } from "./telegram";

export class TelegramError extends Error {
  readonly name = "TelegramError";
  constructor(
    message: string,
    readonly status: number,
    /** Seconds Telegram asks to wait (429). */
    readonly retryAfter: number | null = null,
  ) {
    super(message);
  }
}

export function telegramClient(token: string) {
  const hide = (s: string) => s.split(token).join("***");

  async function call<T>(method: string, body: object, timeoutMs = 30_000): Promise<T> {
    let res: Response;
    try {
      res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (e) {
      const cause = (e as Error & { cause?: Error }).cause?.message;
      throw new TelegramError(hide(`${method}: no answer from Telegram (${(e as Error).name}${cause ? `: ${cause}` : ""})`), 0);
    }
    const j = (await res.json().catch(() => null)) as { ok: boolean; result?: T; description?: string; parameters?: { retry_after?: number } } | null;
    if (!j?.ok) {
      throw new TelegramError(hide(`${method}: Telegram answered HTTP ${res.status}${j?.description ? ` (${j.description})` : ""}`), res.status, j?.parameters?.retry_after ?? null);
    }
    return j.result as T;
  }

  return {
    hide,
    me: () => call<{ id: number; username: string }>("getMe", {}),

    /** Waits up to `waitS` seconds for new messages. Passing `offset` confirms everything before it. */
    updates: (offset: number | undefined, waitS: number) =>
      call<TgUpdate[]>("getUpdates", { offset, timeout: waitS, allowed_updates: ["message", "callback_query"] }, (waitS + 15) * 1000),

    /**
     * Replies with HTML. With `photo` (the token's logo) the logo is shown above the text as
     * the message's link preview, so the text keeps the 4,096-character message limit (a photo
     * caption allows only 1,024). If Telegram refuses the preview, the text goes out alone, so
     * a broken logo never loses the answer.
     */
    async reply(m: TgMessage, html: string, buttons?: Button[][], photo?: string): Promise<void> {
      const common = {
        ...(buttons ? { reply_markup: { inline_keyboard: buttons } } : {}),
        chat_id: m.chat.id,
        parse_mode: "HTML",
        text: html,
        reply_parameters: { message_id: m.message_id, allow_sending_without_reply: true },
        ...(m.is_topic_message && m.message_thread_id ? { message_thread_id: m.message_thread_id } : {}),
      };
      if (photo) {
        try {
          await call("sendMessage", { ...common, link_preview_options: { url: photo, show_above_text: true, prefer_small_media: true } });
          return;
        } catch (e) {
          // a 429 is a real limit: let the caller wait; anything else falls back to plain text
          if (e instanceof TelegramError && e.status === 429) throw e;
        }
      }
      await call("sendMessage", { ...common, link_preview_options: { is_disabled: true } });
    },

    async answerPress(callbackId: string, text?: string, alert?: boolean): Promise<void> {
      await call("answerCallbackQuery", { callback_query_id: callbackId, ...(text ? { text, show_alert: !!alert } : {}) });
    },

    async clearButtons(m: TgMessage): Promise<void> {
      await call("editMessageReplyMarkup", { chat_id: m.chat.id, message_id: m.message_id, reply_markup: { inline_keyboard: [] } });
    },
  };
}
