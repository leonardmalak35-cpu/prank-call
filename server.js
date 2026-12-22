import "node:sqlite";
import express from "express";
import cors from "cors";
import twilio from "twilio";
import { DatabaseSync } from "node:sqlite";
import crypto from "node:crypto";

const app = express();
const db = new DatabaseSync(process.env.DATABASE_PATH || "./ai-call-cloud.db");

db.exec(`
  CREATE TABLE IF NOT EXISTS contacts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT,
    phone TEXT UNIQUE,
    consent_at TEXT,
    consent_note TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS calls (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    external_sid TEXT UNIQUE,
    phone TEXT NOT NULL,
    scenario TEXT NOT NULL,
    prompt TEXT,
    status TEXT NOT NULL DEFAULT 'queued',
    consent_confirmed INTEGER NOT NULL DEFAULT 0,
    call_secret TEXT,
    duration INTEGER DEFAULT 0,
    transcript TEXT,
    started_at TEXT,
    ended_at TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
`);

const callColumns = db.prepare("PRAGMA table_info(calls)").all();
if (!callColumns.some(column => column.name === "call_secret")) {
  db.exec("ALTER TABLE calls ADD COLUMN call_secret TEXT");
}

const config = {
  port: Number(process.env.PORT || 3000),
  publicBaseUrl: (process.env.PUBLIC_BASE_URL || "").replace(/\/$/, ""),
  adminToken: process.env.ADMIN_API_TOKEN || "",
  allowedOrigin: process.env.ALLOWED_ORIGIN || "",
  accountSid: process.env.TWILIO_ACCOUNT_SID || "",
  authToken: process.env.TWILIO_AUTH_TOKEN || "",
  fromNumber: process.env.TWILIO_FROM_NUMBER || "",
  maxCallSeconds: Number(process.env.MAX_CALL_SECONDS || 300),
  dailyCallLimit: Number(process.env.DAILY_CALL_LIMIT || 10),
  aiApiUrl: process.env.AI_API_URL || "",
  aiApiKey: process.env.AI_API_KEY || "",
  aiModel: process.env.AI_MODEL || ""
};

app.use(express.urlencoded({ extended: false }));
app.use(express.json({ limit: "256kb" }));
app.use(cors({
  origin(origin, callback) {
    if (!origin || !config.allowedOrigin || origin === config.allowedOrigin) callback(null, true);
    else callback(new Error("Origin nie je povolený"));
  }
}));

function requireAdmin(req, res, next) {
  if (!config.adminToken) return res.status(503).json({ error: "ADMIN_API_TOKEN nie je nastavený." });
  const provided = req.headers["x-admin-token"] || "";
  const left = Buffer.from(String(provided));
  const right = Buffer.from(config.adminToken);
  if (left.length !== right.length || !crypto.timingSafeEqual(left, right)) {
    return res.status(401).json({ error: "Neplatný admin token." });
  }
  next();
}

function validateTwilioWebhook(req, res, next) {
  if (!config.authToken) return res.status(503).send("Twilio AUTH_TOKEN nie je nastavený.");
  const signature = req.get("X-Twilio-Signature") || "";
  const url = `${config.publicBaseUrl}${req.originalUrl}`;
  if (!twilio.validateRequest(config.authToken, signature, url, req.body)) {
    return res.status(403).send("Neplatný Twilio podpis.");
  }
  next();
}

function normalizePhone(value) {
  const phone = String(value || "").replace(/[^\d+]/g, "");
  if (!phone.startsWith("+421")) return null;
  if (!/^\+421[0-9]{9}$/.test(phone)) return null;
  return phone;
}

function scenarioOpening(scenario, prompt) {
  const openings = {
    radio: "Dobrý deň. Volám z bezpečnej AI rozhlasovej simulácie. Chcela by som sa s vami zhovoriť o krátkej súťažnej otázke.",
    delivery: "Dobrý deň. Volám z bezpečnej AI simulácie doručovacej služby. Ide iba o testovanie doručovacieho scenára.",
    funny: "Dobrý deň. Som AI asistent a tento hovor je dobrovoľná humoristická simulácia.",
    space: "Dobrý deň. Volám z bezpečnej vesmírnej AI simulácie.",
    custom: prompt || "Dobrý deň. Volám v rámci bezpečnej AI hlasovej simulácie."
  };
  return (openings[scenario] || openings.custom).replace(/\s+/g, " ").trim();
}

function localAIResponse(input, scenario, prompt) {
  const text = String(input || "").toLowerCase();
  if (/(nie|stop|koniec|ukonči)/.test(text)) {
    return "Rozumiem. Ďakujem za odpoveď. Hovor môžeme bezpečne ukončiť.";
  }
  if (/(áno|ano|súhlas|dobré|ok)/.test(text)) {
    if (scenario === "radio") return "Výborne. Aká farba sa najčastejšie spája so jasnou oblohou?";
    if (scenario === "delivery") return "Ďakujem za potvrdenie. Ide iba o simuláciu. Žiadna zásielka sa nebude doručovať.";
    if (scenario === "space") return "Systém prijal potvrdenie. Môžete mi povedať bezpečný výber pre ďalší krok?";
    return "Ďakujem. Pokračujeme bezpečne podľa vášho potvrdenia.";
  }
  if (scenario === "funny") return "Rozumiem. Poďme na jeden nenáročný vtip o počítači.";
  if (scenario === "delivery") return "Rozumiem. Môžete mi potvrdiť, že tento hovor vnímáte ako AI simuláciu?";
  if (prompt) return "Rozumiem. Pokračujem podľa vlastného scenára a budem sa držať bezpečných informácií.";
  return "Rozumiem vašej odpovedi. Toto je AI simulovaný hovor a môžete ho kedykoľvek ukončiť.";
}

async function aiResponse(input, scenario, prompt, transcript) {
  if (!config.aiApiUrl || !config.aiApiKey || !config.aiModel) {
    return localAIResponse(input, scenario, prompt);
  }
  try {
    const messages = [
      {
        role: "system",
        content: "Si slovenský AI hlasový asistent. Hovor je automatizovaný simulovaný call. Slovenské odpovede nechaj stručné, prirodzené a vždy informuj, že ide o AI, ak to nie je už jasné. Nepýtaj si citlivé údaje a hovor ukonči na bezpečný pokyn."
      },
      ...(transcript || []).slice(-8).map(item => ({
        role: item.role === "ai" ? "assistant" : "user",
        content: item.text
      }))
    ];
    if (prompt) messages.push({ role: "system", content: `Kontext vlastného scenára: ${prompt}` });
    const response = await fetch(config.aiApiUrl, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${config.aiApiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: config.aiModel,
        messages,
        temperature: 0.7,
        max_tokens: 180
      })
    });
    if (!response.ok) return localAIResponse(input, scenario, prompt);
    const data = await response.json();
    const content = data.choices?.[0]?.message?.content;
    return typeof content === "string" && content.trim()
      ? content.trim().slice(0, 500)
      : localAIResponse(input, scenario, prompt);
  } catch (_error) {
    return localAIResponse(input, scenario, prompt);
  }
}

function callsToday() {
  const row = db.prepare(`
    SELECT COUNT(*) AS count FROM calls
    WHERE created_at >= datetime('now', '-1 day')
      AND status NOT IN ('failed')
  `).get();
  return Number(row?.count || 0);
}

app.get("/api/health", (_req, res) => {
  const twilioReady = Boolean(config.accountSid && config.authToken && config.fromNumber && config.publicBaseUrl);
  res.json({
    status: "ok",
    twilioConfigured: twilioReady,
    ai: "Local rules",
    dailyCallLimit: config.dailyCallLimit,
    callsToday: callsToday()
  });
});

app.post("/api/calls", requireAdmin, async (req, res) => {
  try {
    const phone = normalizePhone(req.body.phone);
    if (!phone) return res.status(400).json({ error: "Zadajte platné slovenské číslo vo formáte +421xxxxxxxxx." });
    if (!req.body.consent) return res.status(400).json({ error: "Výslovný súhlas príjemcu je povinný." });
    if (callsToday() >= config.dailyCallLimit) return res.status(429).json({ error: "Denný limit hovorov bol dosiahnutý." });
    if (!config.accountSid || !config.authToken || !config.fromNumber || !config.publicBaseUrl) {
      return res.status(503).json({ error: "Twilio alebo PUBLIC_BASE_URL nie je nakonfigurovaný." });
    }

    const contact = db.prepare("SELECT * FROM contacts WHERE phone = ?").get(phone);
    if (!contact?.consent_at) return res.status(403).json({ error: "Príjemca ešte nemá uložený a overený súhlas." });

    const scenario = String(req.body.scenario || "custom");
    const prompt = String(req.body.prompt || "").slice(0, 1000);
    const opening = scenarioOpening(scenario, prompt);
    const callSecret = crypto.randomBytes(12).toString("hex");

    db.prepare(`
      INSERT INTO calls (phone, scenario, prompt, status, consent_confirmed, call_secret, transcript, started_at)
      VALUES (?, ?, ?, 'queued', 1, ?, ?, datetime('now'))
    `).run(phone, scenario, prompt, callSecret, JSON.stringify([{ role: "ai", text: opening }]));

    const callRow = db.prepare("SELECT * FROM calls WHERE phone = ? ORDER BY id DESC LIMIT 1").get(phone);
    const twilioClient = twilio(config.accountSid, config.authToken);
    const call = await twilioClient.calls.create({
      to: phone,
      from: config.fromNumber,
      statusCallback: `${config.publicBaseUrl}/webhooks/twilio/status`,
      statusCallbackEvent: ["initiated", "ringing", "answered", "completed"],
      statusCallbackMethod: "POST",
      answerUrl: `${config.publicBaseUrl}/webhooks/twilio/answer?callId=${callRow.id}&secret=${callSecret}`,
      timeout: 30
    });

    db.prepare("UPDATE calls SET external_sid = ? WHERE id = ?").run(call.sid, callRow.id);
    res.status(201).json({
      id: callRow.id,
      sid: call.sid,
      status: call.status,
      phone: phone,
      warning: "Skutočný hovor sa môže účtovať. Príjemca musí byť informovaný o AI."
    });
  } catch (error) {
    console.error(error);
    res.status(502).json({ error: "Hovor sa nepodarilo vytvoriť. Skontrolujte Twilio nastavenie." });
  }
});

app.post("/api/contacts", requireAdmin, (req, res) => {
  const phone = normalizePhone(req.body.phone);
  if (!phone) return res.status(400).json({ error: "Neplatné slovenské telefónne číslo." });
  if (!req.body.consent) return res.status(400).json({ error: "Súhlas je povinný." });
  db.prepare(`
    INSERT INTO contacts (name, phone, consent_at, consent_note)
    VALUES (?, ?, datetime('now'), ?)
    ON CONFLICT(phone) DO UPDATE SET
      name = excluded.name,
      consent_at = excluded.consent_at,
      consent_note = excluded.consent_note
  `).run(String(req.body.name || "").slice(0, 100), phone, String(req.body.consentNote || "").slice(0, 500));
  res.status(201).json({ phone, consent: true });
});

app.get("/api/calls", requireAdmin, (_req, res) => {
  const calls = db.prepare("SELECT id, external_sid, phone, scenario, status, duration, started_at, ended_at, created_at FROM calls ORDER BY id DESC LIMIT 100").all();
  res.json({ calls });
});

app.post("/api/calls/:id/end", requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  const call = db.prepare("SELECT * FROM calls WHERE id = ?").get(id);
  if (!call) return res.status(404).json({ error: "Hovor sa nenašiel." });
  if (!call.external_sid) return res.status(400).json({ error: "Hovor ešte nemá Twilio SID." });
  try {
    const twilioClient = twilio(config.accountSid, config.authToken);
    await twilioClient.calls(call.external_sid).update({ status: "completed" });
    db.prepare("UPDATE calls SET status = 'completed', ended_at = datetime('now') WHERE id = ?").run(id);
    res.json({ ended: true });
  } catch (error) {
    res.status(502).json({ error: "Hovor sa nepodarilo ukončiť." });
  }
});

app.post("/webhooks/twilio/answer", validateTwilioWebhook, (req, res) => {
  const id = Number(req.query.callId);
  const secret = String(req.query.secret || "");
  const call = db.prepare("SELECT * FROM calls WHERE id = ?").get(id);
  if (!call || call.call_secret !== secret) return res.status(403).send("<Response><Hangup/></Response>");
  if (!call) return res.status(404).send("<Response><Say language=\"sk-SK\">Hovor nebol nájdený.</Say></Response>");
  const opening = scenarioOpening(call.scenario, call.prompt);
  const twiml = new twilio.twiml.VoiceResponse();
  twiml.say({ language: "sk-SK" }, `Upozornenie: tento hovor je generovaný umelej inteligenciou. ${opening}`);
  twiml.gather({
    input: "speech",
    language: "sk-SK",
    speechTimeout: "auto",
    timeout: 8,
    action: `${config.publicBaseUrl}/webhooks/twilio/gather?callId=${id}`,
    method: "POST"
  });
  res.type("text/xml").send(twiml.toString());
});

app.post("/webhooks/twilio/gather", validateTwilioWebhook, async (req, res) => {
  const id = Number(req.query.callId);
  const call = db.prepare("SELECT * FROM calls WHERE id = ?").get(id);
  const utterance = String(req.body.SpeechResult || "").slice(0, 1000);
  if (!call) return res.status(404).send("<Response><Hangup/></Response>");

  let transcript = [];
  try { transcript = JSON.parse(call.transcript || "[]"); } catch (_error) { transcript = []; }
  if (utterance) transcript.push({ role: "user", text: utterance });
  const reply = await aiResponse(utterance, call.scenario, call.prompt, transcript);
  transcript.push({ role: "ai", text: reply });
  db.prepare("UPDATE calls SET transcript = ? WHERE id = ?").run(JSON.stringify(transcript), id);

  const twiml = new twilio.twiml.VoiceResponse();
  twiml.say({ language: "sk-SK" }, reply);
  if (/(koniec|ukonči|stop)/i.test(utterance)) {
    twiml.say({ language: "sk-SK" }, "Ďakujem. Dovidenia.");
    twiml.hangup();
  } else {
    twiml.gather({
      input: "speech",
      language: "sk-SK",
      speechTimeout: "auto",
      timeout: 8,
      action: `${config.publicBaseUrl}/webhooks/twilio/gather?callId=${id}`,
      method: "POST"
    });
  }
  res.type("text/xml").send(twiml.toString());
});

app.post("/webhooks/twilio/status", validateTwilioWebhook, (req, res) => {
  const sid = req.body.CallSid;
  const status = req.body.CallStatus;
  const duration = Number(req.body.CallDuration || 0);
  if (sid) {
    db.prepare(`
      UPDATE calls SET status = ?, duration = ?, ended_at = CASE WHEN ? IN ('completed','failed','busy','no-answer','canceled') THEN datetime('now') ELSE ended_at END
      WHERE external_sid = ?
    `).run(status, duration, status, sid);
  }
  res.sendStatus(204);
});

app.listen(config.port, () => {
  console.log(`AI Call Cloud backend listening on port ${config.port}`);
});
