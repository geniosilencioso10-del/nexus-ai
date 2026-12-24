
const $ = s => document.querySelector(s);

const S = {
  chats: JSON.parse(localStorage.getItem("nx_chats") || "[]"),
  id: null,
  memory: localStorage.getItem("nx_memory") || "",
  docs: JSON.parse(localStorage.getItem("nx_docs") || "[]"),
  file: null,
  recorder: null,
  parts: [],
  busy: false
};

/* =========================
   SEGURANÇA E FORMATAÇÃO
========================= */

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[c]);
}

function inlineMarkdown(text) {
  let s = esc(text);

  s = s.replace(/`([^`]+)`/g, "<code>$1</code>");

  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g,
    (_, label, url) =>
      `<a href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>`
  );

  s = s.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  s = s.replace(/__(.+?)__/g, "<strong>$1</strong>");
  s = s.replace(/\*(.+?)\*/g, "<em>$1</em>");

  return s;
}

function markdown(text) {
  const lines = String(text ?? "").replace(/\r/g, "").split("\n");

  let html = "";
  let paragraph = [];
  let list = null;
  let listItems = [];
  let code = false;
  let codeLines = [];
  let language = "";
  let quote = [];

  function flushParagraph() {
    if (!paragraph.length) return;

    html += `<p>${paragraph.map(inlineMarkdown).join("<br>")}</p>`;
    paragraph = [];
  }

  function flushList() {
    if (!list) return;

    const tag = list === "ordered" ? "ol" : "ul";

    html += `<${tag}>${listItems.map(x =>
      `<li>${inlineMarkdown(x)}</li>`
    ).join("")}</${tag}>`;

    list = null;
    listItems = [];
  }

  function flushQuote() {
    if (!quote.length) return;

    html += `<blockquote>${quote.map(x =>
      `<p>${inlineMarkdown(x)}</p>`
    ).join("")}</blockquote>`;

    quote = [];
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    if (line.trim().startsWith("```")) {
      flushParagraph();
      flushList();
      flushQuote();

      if (!code) {
        code = true;
        language = line.trim().slice(3).trim();
        codeLines = [];
      } else {
        html += `
          <div class="nx-code">
            <div class="nx-code-head">
              <span>${esc(language || "Código")}</span>
              <button type="button" class="nx-copy-code">Copiar código</button>
            </div>
            <pre><code>${esc(codeLines.join("\n"))}</code></pre>
          </div>`;

        code = false;
      }

      continue;
    }

    if (code) {
      codeLines.push(line);
      continue;
    }

    if (!line.trim()) {
      flushParagraph();
      flushList();
      flushQuote();
      continue;
    }

    if (line.trim().startsWith(">")) {
      flushParagraph();
      flushList();

      quote.push(line.replace(/^\s*>\s?/, ""));
      continue;
    } else {
      flushQuote();
    }

    const heading = line.match(/^(#{1,4})\s+(.+)$/);

    if (heading) {
      flushParagraph();
      flushList();

      const level = heading[1].length;

      html += `<h${level}>${inlineMarkdown(heading[2])}</h${level}>`;
      continue;
    }

    if (/^(-{3,}|\*{3,}|_{3,})$/.test(line.trim())) {
      flushParagraph();
      flushList();

      html += "<hr>";
      continue;
    }

    const unordered = line.match(/^\s*[-*+]\s+(.+)$/);
    const ordered = line.match(/^\s*\d+[.)]\s+(.+)$/);

    if (unordered || ordered) {
      flushParagraph();

      const type = ordered ? "ordered" : "unordered";

      if (list && list !== type) flushList();

      if (!list) {
        list = type;
        listItems = [];
      }

      listItems.push((unordered || ordered)[1]);
      continue;
    }

    flushList();

    if (
      line.includes("|") &&
      i + 1 < lines.length &&
      /^\s*\|?[\s:|-]+\|?\s*$/.test(lines[i + 1])
    ) {
      flushParagraph();

      const parseRow = row =>
        row.trim().replace(/^\||\|$/g, "").split("|").map(x => x.trim());

      const headers = parseRow(line);

      i++;

      html += "<div class='nx-table-wrap'><table><thead><tr>";

      headers.forEach(h => {
        html += `<th>${inlineMarkdown(h)}</th>`;
      });

      html += "</tr></thead><tbody>";

      while (i + 1 < lines.length && lines[i + 1].includes("|")) {
        i++;

        const cells = parseRow(lines[i]);

        html += "<tr>";

        headers.forEach((_, index) => {
          html += `<td>${inlineMarkdown(cells[index] || "")}</td>`;
        });

        html += "</tr>";
      }

      html += "</tbody></table></div>";
      continue;
    }

    paragraph.push(line);
  }

  if (code) {
    html += `
      <div class="nx-code">
        <div class="nx-code-head">
          <span>${esc(language || "Código")}</span>
          <button type="button" class="nx-copy-code">Copiar código</button>
        </div>
        <pre><code>${esc(codeLines.join("\n"))}</code></pre>
      </div>`;
  }

  flushParagraph();
  flushList();
  flushQuote();

  return html;
}

/* =========================
   CONVERSAS
========================= */

function save() {
  localStorage.setItem("nx_chats", JSON.stringify(S.chats));
  drawHistory();
}

function chat() {
  return S.chats.find(x => x.id === S.id);
}

function newChat() {
  const c = {
    id: crypto.randomUUID(),
    title: "Nova conversa",
    messages: []
  };

  S.chats.unshift(c);
  S.id = c.id;

  save();
  draw();

  const welcome = $("#welcome");

  if (welcome) welcome.style.display = "block";

  view("chat");
}

/* =========================
   HISTÓRICO COMPLETO
========================= */

function drawHistory() {
  const history = $("#history");

  if (!history) return;

  history.innerHTML = "";

  // Mostrar todas as conversas, sem limite de 20

  S.chats.forEach(c => {
    const b = document.createElement("button");

    b.type = "button";
    b.textContent = c.title || "Nova conversa";

    b.className =
      c.id === S.id ? "history-active" : "";

    b.onclick = () => {
      S.id = c.id;

      draw();

      const welcome = $("#welcome");

      if (welcome) {
        welcome.style.display =
          c.messages.length ? "none" : "block";
      }

      view("chat");
    };

    history.append(b);
  });
}

/* =========================
   DESENHAR MENSAGENS
========================= */

function draw() {
  const el = $("#messages");

  if (!el) return;

  el.innerHTML = "";

  (chat()?.messages || []).forEach(m => {
    const row = document.createElement("div");

    row.className = "msg " + m.role;

    const bubble = document.createElement("div");

    bubble.className = "bubble";

    if (m.role === "assistant") {
      bubble.innerHTML = markdown(m.content);
    } else {
      const content = document.createElement("div");

      content.className = "user-content";
      content.textContent = m.content || "";

      bubble.append(content);
    }

    if (m.image) {
      const img = document.createElement("img");

      img.src = m.image;
      img.alt = "Imagem anexada";
      img.className = "message-image";

      bubble.append(img);
    }

    if (m.role === "assistant") {
      const mark = document.createElement("div");

      mark.className = "mark";
      mark.textContent = "N";

      row.append(mark, bubble);

      if (m.content && !m.pending) {
        const actions = document.createElement("div");

        actions.className = "nx-message-actions";

        const copy = document.createElement("button");

        copy.textContent = "Copiar resposta";

        copy.onclick = () =>
          navigator.clipboard.writeText(m.content)
            .then(() => {
              copy.textContent = "Copiado!";

              setTimeout(() => {
                copy.textContent = "Copiar resposta";
              }, 1500);
            })
            .catch(() => alert("Não foi possível copiar."));

        actions.append(copy);
        row.append(actions);
      }
    } else {
      row.append(bubble);
    }

    el.append(row);
  });

  // Copiar código

  el.querySelectorAll(".nx-copy-code").forEach(button => {
    button.onclick = () => {
      const code = button.closest(".nx-code")
        .querySelector("code").textContent;

      navigator.clipboard.writeText(code).then(() => {
        button.textContent = "Copiado!";

        setTimeout(() => {
          button.textContent = "Copiar código";
        }, 1500);
      });
    };
  });

  el.scrollTop = el.scrollHeight;
}

function add(role, content, image) {
  const c = chat();

  if (!c) return;

  c.messages.push({
    role,
    content,
    image
  });

  if (c.messages.length === 1) {
    c.title = (content || "Imagem").slice(0, 36);
  }

  save();
  draw();
}

/* =========================
   NAVEGAÇÃO
========================= */

function view(v) {
  ["chat", "library", "links", "create"].forEach(x => {
    const element = $("#" + x + "View");

    if (element) {
      element.classList.toggle("active", x === v);
    }
  });

  document.querySelectorAll(".nav").forEach(b => {
    b.classList.toggle("active", b.dataset.view === v);
  });

  const heading = $("#heading");

  if (heading) {
    heading.textContent = ({
      chat: "Assistente",
      library: "Biblioteca",
      links: "Analisar links",
      create: "Criar imagem"
    })[v] || "Nexus AI";
  }

  const sidebar = $("#sidebar");

  if (sidebar) sidebar.classList.remove("open");
}

document.querySelectorAll(".nav").forEach(b => {
  b.onclick = () => view(b.dataset.view);
});

if ($("#menu")) {
  $("#menu").onclick = () =>
    $("#sidebar").classList.toggle("open");
}

if ($("#newChat")) {
  $("#newChat").onclick = newChat;
}

document.querySelectorAll(".cards button").forEach(b => {
  b.onclick = () => {
    $("#prompt").value = b.dataset.prompt;
    send();
  };
});

/* =========================
   ENVIO DE MENSAGENS
========================= */

async function send(extra = "") {
  if (S.busy) return;

  const input = $("#prompt");

  if (!input) return;

  const text = (input.value.trim() + " " + extra).trim();

  if (!text && !S.file) return;

  if (!S.id) newChat();

  const f = S.file;

  S.file = null;

  $("#attached").textContent = "";

  input.value = "";
  input.style.height = "auto";

  $("#welcome").style.display = "none";

  const content = text || "Analisa o anexo.";

  if (f?.kind === "image") {
    add("user", content, f.data);
  } else {
    add("user", content);
  }

  const c = chat();

  if (!c) return;

  c.messages.push({
    role: "assistant",
    content: "A Nexus está a pensar…",
    pending: true
  });

  S.busy = true;

  $("#send").disabled = true;
  $("#send").textContent = "…";

  draw();

  try {
    const msgs = c.messages.slice(0, -1).map(m => ({
      role: m.role,

      content: m.role === "user" && m.image
        ? [
            {
              type: "text",
              text: m.content
            },
            {
              type: "image_url",
              image_url: {
                url: m.image
              }
            }
          ]
        : m.content
    }));

    const knowledge = S.docs
      .map(d => `DOCUMENTO ${d.name}:\n${d.text}`)
      .join("\n\n")
      .slice(0, 12000);

    const response = await fetch("/api/chat", {
      method: "POST",

      headers: {
        "Content-Type": "application/json"
      },

      body: JSON.stringify({
        messages: msgs,
        memory: S.memory,
        knowledge
      })
    });

    const data = await response.json();

    if (!response.ok) {
      throw Error(
        data.error ||
        "A Nexus AI não conseguiu responder."
      );
    }

    c.messages.pop();

    c.messages.push({
      role: "assistant",
      content: data.answer || "A Nexus AI não devolveu uma resposta."
    });

  } catch (e) {
    c.messages.pop();

    c.messages.push({
      role: "assistant",
      content: "Não consegui responder: " + e.message
    });

  } finally {
    S.busy = false;

    $("#send").disabled = false;
    $("#send").textContent = "➤";

    save();
    draw();
  }
}

if ($("#send")) {
  $("#send").onclick = () => send();
}

if ($("#prompt")) {
  $("#prompt").onkeydown = e => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  };

  $("#prompt").oninput = e => {
    e.target.style.height = "auto";

    e.target.style.height =
      Math.min(150, e.target.scrollHeight) + "px";
  };
}

/* =========================
   ANEXOS
========================= */

if ($("#fileBtn")) {
  $("#fileBtn").onclick = () => $("#fileInput").click();
}

if ($("#fileInput")) {
  $("#fileInput").onchange = e => {
    const file = e.target.files[0];

    if (!file) return;

    if (file.size > 8 * 1024 * 1024) {
      alert("Máximo 8 MB para anexos.");

      e.target.value = "";
      return;
    }

    const reader = new FileReader();

    reader.onload = () => {
      S.file = {
        kind: file.type.startsWith("image/") ? "image" : "doc",
        data: reader.result,
        name: file.name
      };

      $("#attached").textContent =
        "Anexo pronto: " + file.name;

      if (S.file.kind === "doc") {
        importDoc(file, true);
      }
    };

    reader.readAsDataURL(file);
  };
}

async function importDoc(file, fromChat = false) {
  const fd = new FormData();

  fd.append("file", file);

  try {
    const r = await fetch("/api/document", {
      method: "POST",
      body: fd
    });

    const d = await r.json();

    if (!r.ok) {
      throw Error(d.error || "Falha ao importar documento.");
    }

    const item = {
      name: d.name,
      text: d.text
    };

    S.docs = S.docs.filter(x => x.name !== item.name);

    S.docs.push(item);

    localStorage.setItem("nx_docs", JSON.stringify(S.docs));

    renderDocs();

    if (fromChat) {
      S.file = null;

      $("#attached").textContent =
        "Documento adicionado à Biblioteca: " + d.name;
    }

  } catch (e) {
    alert(e.message);
  }
}

if ($("#addDoc")) {
  $("#addDoc").onclick = () => {
    const f = $("#docInput").files[0];

    if (f) importDoc(f);
  };
}

function renderDocs() {
  const docs = $("#docs");

  if (!docs) return;

  docs.innerHTML = "";

  if (!S.docs.length) {
    docs.textContent = "Ainda não existem documentos.";
    return;
  }

  S.docs.forEach((d, i) => {
    const item = document.createElement("div");

    item.className = "nx-document";

    const name = document.createElement("span");

    name.textContent = "▤ " + d.name;

    const info = document.createElement("small");

    info.textContent =
      ` · ${d.text.length.toLocaleString()} caracteres`;

    const remove = document.createElement("button");

    remove.textContent = "Remover";

    remove.onclick = () => {
      S.docs.splice(i, 1);

      localStorage.setItem(
        "nx_docs",
        JSON.stringify(S.docs)
      );

      renderDocs();
    };

    item.append(name, info, remove);

    docs.append(item);
  });
}

/* =========================
   MEMÓRIA
========================= */

if ($("#memory")) {
  $("#memory").value = S.memory;
}

if ($("#saveMemory")) {
  $("#saveMemory").onclick = () => {
    S.memory = $("#memory").value;

    localStorage.setItem("nx_memory", S.memory);

    alert("Memória guardada neste dispositivo.");
  };
}

renderDocs();

/* =========================
   ANÁLISE DE LINKS
========================= */

if ($("#readLink")) {
  $("#readLink").onclick = async () => {
    const out = $("#linkOutput");

    out.textContent = "A analisar página…";

    try {
      const r = await fetch("/api/analyze-link", {
        method: "POST",

        headers: {
          "Content-Type": "application/json"
        },

        body: JSON.stringify({
          url: $("#url").value
        })
      });

      const d = await r.json();

      if (!r.ok) {
        throw Error(d.error || "Falha ao analisar link.");
      }

      view("chat");

      if (!S.id) newChat();

      $("#welcome").style.display = "none";

      $("#prompt").value =
        `Analisa esta página. Resume os pontos principais, identifica informações importantes e responde em português.
Título: ${d.title}
URL: ${d.url}
Descrição: ${d.description}
Conteúdo:
${d.text}`;

      send();

    } catch (e) {
      out.textContent = e.message;
    }
  };
}

/* =========================
   PESQUISA
========================= */

if ($("#searchWeb")) {
  $("#searchWeb").onclick = async () => {
    const out = $("#searchOutput");

    out.textContent = "A pesquisar…";

    try {
      const r = await fetch("/api/search", {
        method: "POST",

        headers: {
          "Content-Type": "application/json"
        },

        body: JSON.stringify({
          query: $("#query").value
        })
      });

      const d = await r.json();

      if (!r.ok) {
        throw Error(d.error || "Falha na pesquisa.");
      }

      out.textContent =
        (d.answer || "") + "\n\n" +
        (d.results || []).map(x =>
          `${x.title}\n${x.url}\n${x.content}`
        ).join("\n\n");

    } catch (e) {
      out.textContent = e.message;
    }
  };
}

/* =========================
   GERAÇÃO DE IMAGENS
========================= */

if ($("#generate")) {
  $("#generate").onclick = async () => {
    const out = $("#imageOutput");

    out.textContent = "A Nexus AI está a criar a imagem…";

    try {
      const prompt = $("#imagePrompt").value.trim();

      if (!prompt) {
        throw Error("Descreve a imagem que desejas criar.");
      }

      const r = await fetch("/api/image", {
        method: "POST",

        headers: {
          "Content-Type": "application/json"
        },

        body: JSON.stringify({
          prompt
        })
      });

      const d = await r.json();

      if (!r.ok) {
        throw Error(
          d.error || "A Nexus AI não conseguiu criar a imagem."
        );
      }

      if (!d.url) {
        throw Error("A Nexus AI não devolveu uma imagem.");
      }

      out.innerHTML = "";

      const img = document.createElement("img");

      img.src = d.url;
      img.alt = "Imagem criada pela Nexus AI";

      img.style.width = "100%";
      img.style.height = "auto";
      img.style.borderRadius = "14px";
      img.style.marginTop = "15px";

      const link = document.createElement("a");

      link.href = d.url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = "Abrir imagem";

      link.style.display = "block";
      link.style.marginTop = "12px";

      const download = document.createElement("a");

      download.href = d.url;
      download.download = "nexus-ai-imagem.png";
      download.textContent = "Guardar imagem";

      download.style.display = "block";
      download.style.marginTop = "10px";

      out.append(img, link, download);

    } catch (e) {
      out.textContent = e.message;
    }
  };
}

/* =========================
   VOZ
========================= */

if ($("#voice")) {
  $("#voice").onclick = async () => {
    if (
      !navigator.mediaDevices?.getUserMedia ||
      !window.MediaRecorder
    ) {
      alert("Gravação não suportada neste navegador.");
      return;
    }

    if (S.recorder) {
      S.recorder.stop();
      return;
    }

    try {
      const stream =
        await navigator.mediaDevices.getUserMedia({
          audio: true
        });

      const chunks = [];

      const rec = new MediaRecorder(stream);

      S.recorder = rec;

      rec.ondataavailable = e => chunks.push(e.data);

      rec.onstop = async () => {
        stream.getTracks().forEach(t => t.stop());

        S.recorder = null;

        $("#voice").textContent = "🎙";

        const fd = new FormData();

        fd.append(
          "audio",
          new Blob(chunks, {
            type: rec.mimeType
          }),
          "voice.webm"
        );

        try {
          const r = await fetch("/api/transcribe", {
            method: "POST",
            body: fd
          });

          const d = await r.json();

          if (!r.ok) {
            throw Error(d.error || "Falha na transcrição.");
          }

          $("#prompt").value +=
            ($("#prompt").value ? " " : "") + d.text;

        } catch (e) {
          alert(e.message);
        }
      };

      rec.start();

      $("#voice").textContent = "■";

      setTimeout(() => {
        if (S.recorder) S.recorder.stop();
      }, 60000);

    } catch (e) {
      alert(
        "Não foi possível aceder ao microfone: " + e.message
      );
    }
  };
}

/* =========================
   ESTADO DO SERVIDOR
========================= */

fetch("/api/health")
  .then(r => r.json())
  .then(d => {
    const status = $("#status");

    if (status) {
      status.textContent = d.providers?.length
        ? "Nexus AI ativa"
        : d.features?.chat
          ? "Nexus AI ativa"
          : "Servidor sem IA configurada";
    }

    const indicator = $(".sidebar-foot i");

    if (indicator) {
      indicator.classList.toggle(
        "ok",
        !!d.features?.chat
      );
    }
  })
  .catch(() => {
    if ($("#status")) {
      $("#status").textContent = "Servidor indisponível";
    }
  });

/* =========================
   INICIALIZAÇÃO
========================= */

if (!S.chats.length) {
  newChat();

} else {
  S.id = S.chats[0].id;

  drawHistory();
  draw();

  if ($("#welcome")) {
    $("#welcome").style.display =
      chat()?.messages.length ? "none" : "block";
  }
}

/* =========================
   HISTÓRICO: ATUALIZAÇÃO
========================= */

drawHistory();

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw.js")
    .catch(() => {});
}
