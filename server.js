
import express from "express";
import helmet from "helmet";
import cors from "cors";
import rateLimit from "express-rate-limit";
import multer from "multer";
import * as cheerio from "cheerio";
import pdf from "pdf-parse/lib/pdf-parse.js";
import mammoth from "mammoth";
import dns from "node:dns/promises";
import net from "node:net";

const app = express();
const PORT = process.env.PORT || 3000;

app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({ origin: true }));
app.use(express.json({ limit: "18mb" }));
app.use(express.static("public"));

app.use("/api/", rateLimit({
  windowMs: 60000,
  limit: 45,
  standardHeaders: true,
  legacyHeaders: false
}));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 12 * 1024 * 1024, files: 1 }
});

// GEMINI EXCLUSIVO
const GEMINI_MODEL = process.env.GEMINI_DEFAULT_MODEL || "gemini-2.0-flash";

function requireGemini() {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error("O serviço de IA não está configurado.");
  }
}

// Estado do servidor
app.get("/api/health", (_, res) => {
  res.json({
    ok: true,
    app: "Nexus AI",
    ai: "available",
    features: {
      chat: !!process.env.GEMINI_API_KEY,
      search: !!process.env.TAVILY_API_KEY,
      images: !!process.env.IMAGE_API_KEY,
      documents: true,
      voice: !!process.env.GROQ_API_KEY
    }
  });
});

// Não expõe fornecedores nem chaves
app.get("/api/models", (_, res) => {
  res.json({
    provider: "nexus",
    model: "Nexus AI",
    available: !!process.env.GEMINI_API_KEY
  });
});

function cleanMessages(messages) {
  return messages.slice(-24).map(m => {
    if (m.role === "assistant") {
      return {
        role: "model",
        parts: [{ text: String(m.content || "").slice(0, 18000) }]
      };
    }

    let parts = [];

    if (Array.isArray(m.content)) {
      parts = m.content.map(p => {
        if (p.type === "text") {
          return { text: String(p.text || "").slice(0, 14000) };
        }

        if (
          p.type === "image_url" &&
          typeof p.image_url?.url === "string" &&
          p.image_url.url.startsWith("data:image/")
        ) {
          const url = p.image_url.url;
          return {
            inline_data: {
              mime_type: url.slice(5, url.indexOf(";")),
              data: url.split(",")[1]
            }
          };
        }

        return { text: "[Anexo não suportado]" };
      });
    } else {
      parts = [{ text: String(m.content || "").slice(0, 18000) }];
    }

    return { role: "user", parts };
  });
}

// CONVERSAÇÃO GEMINI
app.post("/api/chat", async (req, res) => {
  try {
    requireGemini();

    const {
      messages,
      memory = "",
      knowledge = ""
    } = req.body || {};

    if (!Array.isArray(messages) || !messages.length) {
      return res.status(400).json({
        error: "Escreve uma mensagem para começar."
      });
    }

    const system = `
És a Nexus AI, uma inteligência artificial universal.
Responde no idioma do utilizador, por padrão português.
Ajuda em estudo, ciência, programação, escrita,
planeamento, análise e criatividade.

Dá respostas claras, organizadas e úteis.
Usa títulos, listas e exemplos quando apropriado.
Não inventes fontes nem afirmes que realizaste ações
que não realizaste.

Memória do utilizador:
${String(memory).slice(0, 5000)}

Base de conhecimento:
${String(knowledge).slice(0, 12000)}
`;

    const contents = cleanMessages(messages);

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(GEMINI_MODEL)}:generateContent?key=${process.env.GEMINI_API_KEY}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: system }]
          },
          contents,
          generationConfig: {
            temperature: 0.65,
            maxOutputTokens: 3000
          }
        })
      }
    );

    const data = await response.json();

    if (!response.ok) {
      console.error("Gemini error:", data.error?.message);
      throw new Error("Não foi possível obter uma resposta da Nexus AI.");
    }

    const answer =
      data.candidates?.[0]?.content?.parts
        ?.map(p => p.text || "")
        .join("") || "Não consegui gerar uma resposta.";

    res.json({
      answer,
      provider: "nexus",
      model: "Nexus AI"
    });

  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ANÁLISE DE LINKS
function isPublicIp(ip) {
  if (net.isIP(ip) === 4) {
    const a = ip.split(".").map(Number);

    return !(
      a[0] === 10 ||
      a[0] === 127 ||
      a[0] === 0 ||
      a[0] >= 224 ||
      (a[0] === 169 && a[1] === 254) ||
      (a[0] === 172 && a[1] >= 16 && a[1] <= 31) ||
      (a[0] === 192 && a[1] === 168)
    );
  }

  if (net.isIP(ip) === 6) {
    return !(
      ip === "::1" ||
      ip === "::" ||
      ip.toLowerCase().startsWith("fc") ||
      ip.toLowerCase().startsWith("fd") ||
      ip.toLowerCase().startsWith("fe80")
    );
  }

  return false;
}

async function checkedFetch(raw) {
  let u = new URL(raw);

  for (let i = 0; i < 5; i++) {
    if (!["http:", "https:"].includes(u.protocol)) {
      throw new Error("Apenas links HTTP/HTTPS são permitidos.");
    }

    const ips = await dns.lookup(u.hostname, { all: true });

    if (!ips.length || ips.some(x => !isPublicIp(x.address))) {
      throw new Error("Endereço de rede não permitido.");
    }

    const response = await fetch(u, {
      redirect: "manual",
      signal: AbortSignal.timeout(12000)
    });

    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get("location");
      if (!location) throw new Error("Redirecionamento inválido.");
      u = new URL(location, u);
      continue;
    }

    if (!response.ok) {
      throw new Error(`O site respondeu ${response.status}.`);
    }

    return { response, url: u };
  }

  throw new Error("Demasiados redirecionamentos.");
}

app.post("/api/analyze-link", async (req, res) => {
  try {
    const raw = String(req.body?.url || "").trim();
    if (!raw) throw new Error("Cola um link.");

    const { response, url } = await checkedFetch(raw);
    const type = response.headers.get("content-type") || "";

    if (!type.includes("text/html") && !type.includes("text/plain")) {
      throw new Error("Formato de página não suportado.");
    }

    const html = (await response.text()).slice(0, 1500000);
    const $ = cheerio.load(html);

    $("script,style,noscript,svg,nav,footer,header,form").remove();

    res.json({
      title: $("title").first().text().trim() || url.hostname,
      description: $('meta[name="description"]').attr("content") || "",
      url: url.href,
      text: ($("main").text() || $("article").text() || $("body").text())
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 15000)
    });

  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

// PESQUISA WEB
app.post("/api/search", async (req, res) => {
  try {
    if (!process.env.TAVILY_API_KEY) {
      throw new Error("Pesquisa web não configurada.");
    }

    const query = String(req.body?.query || "").slice(0, 400);
    if (!query) throw new Error("Escreve o que queres pesquisar.");

    const response = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        api_key: process.env.TAVILY_API_KEY,
        query,
        search_depth: "basic",
        max_results: 6,
        include_answer: true
      })
    });

    const data = await response.json();

    if (!response.ok) throw new Error("Pesquisa falhou.");

    res.json({
      answer: data.answer || "",
      results: (data.results || []).map(x => ({
        title: x.title,
        url: x.url,
        content: x.content
      }))
    });

  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

// DOCUMENTOS
app.post("/api/document", upload.single("file"), async (req, res) => {
  try {
    if (!req.file) throw new Error("Seleciona um documento.");

    const f = req.file;
    let text = "";

    if (f.originalname.toLowerCase().endsWith(".pdf")) {
      const d = await pdf(f.buffer);
      text = d.text;
    } else if (f.originalname.toLowerCase().endsWith(".docx")) {
      const d = await mammoth.extractRawText({ buffer: f.buffer });
      text = d.value;
    } else if (/\.(txt|md|csv)$/i.test(f.originalname)) {
      text = f.buffer.toString("utf8");
    } else {
      throw new Error("Formato não suportado.");
    }

    res.json({
      name: f.originalname,
      text: text.replace(/\s+/g, " ").slice(0, 30000)
    });

  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

// TRANSCRIÇÃO DE ÁUDIO
app.post("/api/transcribe", upload.single("audio"), async (req, res) => {
  try {
    if (!process.env.GROQ_API_KEY) {
      throw new Error("Transcrição não configurada.");
    }

    if (!req.file) throw new Error("Envia um áudio.");

    const form = new FormData();

    form.append(
      "file",
      new Blob([req.file.buffer], {
        type: req.file.mimetype || "audio/webm"
      }),
      req.file.originalname || "voice.webm"
    );

    form.append("model", "whisper-large-v3-turbo");

    const response = await fetch(
      "https://api.groq.com/openai/v1/audio/transcriptions",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.GROQ_API_KEY}`
        },
        body: form
      }
    );

    const data = await response.json();

    if (!response.ok) throw new Error("Falha na transcrição.");

    res.json({ text: data.text || "" });

  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

// GERAÇÃO DE IMAGENS
app.post("/api/image", async (req, res) => {
  try {
    if (!process.env.IMAGE_API_KEY) {
      throw new Error("Geração de imagens não configurada.");
    }

    const prompt = String(req.body?.prompt || "").slice(0, 2000);
    if (!prompt) throw new Error("Descreve a imagem.");

    const response = await fetch(
      process.env.IMAGE_API_URL || "https://api.openai.com/v1/images/generations",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.IMAGE_API_KEY}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          model: process.env.IMAGE_MODEL || "dall-e-3",
          prompt,
          n: 1,
          size: "1024x1024",
          response_format: "url"
        })
      }
    );

    const data = await response.json();

    if (!response.ok) throw new Error("Falha na geração.");

    res.json({ url: data.data?.[0]?.url || null });

  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.listen(PORT, "0.0.0.0", () => {
  console.log("Nexus AI iniciada.");
});
