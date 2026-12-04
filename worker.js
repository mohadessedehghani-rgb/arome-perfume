const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" }
  });

async function telegramSend(env, chatId, text, replyMarkup) {
  const body = { chat_id: chatId, text };
  if (replyMarkup) body.reply_markup = replyMarkup;
  const response = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_TOKEN}/sendMessage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body)
  });
  if (!response.ok) throw new Error("Telegram sendMessage failed");
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === "GET" && (url.pathname === "/" || url.pathname === "/index.html")) {
      return env.ASSETS.fetch(request);
    }

    if (request.method === "GET" && url.pathname === "/health") {
      return json({ ok: true, app: "Arome" });
    }

    if (request.method === "POST" && url.pathname === "/api/design") {
      try {
        const body = await request.json();
        const name = String(body.name || "").trim().slice(0, 60);
        const mood = String(body.mood || "").trim().slice(0, 40);
        const notes = Array.isArray(body.notes) ? body.notes.map(x => String(x).slice(0, 40)).slice(0, 10) : [];
        if (!name || !mood) return json({ error: "نام و حال‌وهوای رایحه الزامی است." }, 400);
        await env.DB.prepare(
          "INSERT INTO designs (name, mood, notes) VALUES (?, ?, ?)"
        ).bind(name, mood, JSON.stringify(notes)).run();
        return json({ ok: true });
      } catch (error) {
        return json({ error: "ذخیره در دیتابیس انجام نشد. تنظیمات D1 را بررسی کنید." }, 500);
      }
    }

    // Telegram webhook. Configure the webhook URL as /telegram and set
    // TELEGRAM_TOKEN and APP_URL as Worker secrets/variables.
    if (request.method === "POST" && url.pathname === "/telegram") {
      try {
        const update = await request.json();
        const message = update.message;
        if (!message?.chat?.id) return new Response("OK");
        const chatId = String(message.chat.id);
        const incoming = String(message.text || "");
        await env.DB.prepare(
          "INSERT INTO messages (chat_id, message) VALUES (?, ?)"
        ).bind(chatId, incoming).run();

        const appUrl = env.APP_URL;
        if (incoming === "/start" || incoming.startsWith("/start ")) {
          if (!appUrl) throw new Error("APP_URL is not configured");
          await telegramSend(
            env,
            chatId,
            "به Arôme خوش آمدی 🌿\nبرای ساخت ترکیب عطر شخصی خودت، دکمه زیر را بزن.",
            { inline_keyboard: [[{ text: "باز کردن سامانه", web_app: { url: appUrl } }]] }
          );
        } else {
          await telegramSend(env, chatId, "پیامت دریافت شد 🌿 برای ورود به محیط عطرسازی، دستور /start را بفرست.");
        }
        return new Response("OK");
      } catch (error) {
        return new Response("Webhook error", { status: 500 });
      }
    }

    return new Response("Not found", { status: 404 });
  }
};