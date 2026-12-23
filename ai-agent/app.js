const $ = id => document.getElementById(id);
pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const fresh = () => ({ id: Date.now(), title: "New chat", history: [], docs: [] });
let chats = load("chats", []), chat = chats[0] || fresh(), images = [], abort = null;

for (const m of ["General","Mathematics","Physics","Chemistry","Biology","Coding","History","Writing"]) $("mode").add(new Option(m));

function save() {
  chats = [chat, ...chats.filter(c => c.id !== chat.id)].slice(0, 30);
  try { localStorage.setItem("chats", JSON.stringify(chats)); }
  catch { $("status").textContent = "Browser storage is full. Delete some chats."; }
  list();
}
function list() {
  $("chats").replaceChildren(...(chats.some(c => c.id === chat.id) ? chats : [chat, ...chats]).map(c => new Option(c.title, c.id)));
  $("chats").value = chat.id;
}
function render(el, text) {
  const math = [];
  const safe = text.replace(/```[\s\S]*?```|`[^`]*`|\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|\$([^$\n]+)\$/g, (all, a, b, c, d) => {
    const tex = a || b || c || d;
    if (!tex) return all;
    math.push(katex.renderToString(tex, { displayMode: !!(a || b), throwOnError: false }));
    return `@@${math.length - 1}@@`;
  });
  el.innerHTML = DOMPurify.sanitize(marked.parse(safe).replace(/@@(\d+)@@/g, (x, i) => math[i] ?? x));
}
function bubble(role, text) {
  const el = document.createElement("div");
  el.className = "m " + role; render(el, text); $("log").append(el);
  $("log").scrollTop = $("log").scrollHeight;
  return el;
}
function show() { $("log").replaceChildren(); chat.history.forEach(m => bubble(m.role, m.content)); list(); }

function shrink(source, w, h) {
  const s = Math.min(1, 896 / Math.max(w, h)), c = document.createElement("canvas");
  c.width = w * s; c.height = h * s;
  const x = c.getContext("2d");
  x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(source, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.8);
}
async function addFile(f) {
  if (f.size > 15e6) throw new Error("over 15 MB");
  if (f.type.startsWith("image/")) {
    const b = await createImageBitmap(f);
    images.push(shrink(b, b.width, b.height));
  } else if (/\.pdf$/i.test(f.name)) {
    const pdf = await pdfjsLib.getDocument({ data: await f.arrayBuffer(), isEvalSupported: false }).promise;
    const pages = [];
    for (let i = 1; i <= Math.min(pdf.numPages, 100); i++) {
      const t = await (await pdf.getPage(i)).getTextContent();
      pages.push(t.items.map(x => x.str).join(" "));
    }
    if (pages.join("").length >= 50 * pages.length) pages.forEach((t, i) => chunk(`${f.name} page ${i + 1}`, t));
    else for (let i = 1; i <= Math.min(pdf.numPages, 3); i++) {
      const p = await pdf.getPage(i), v = p.getViewport({ scale: 1.5 }), c = document.createElement("canvas");
      c.width = v.width; c.height = v.height;
      await p.render({ canvasContext: c.getContext("2d"), viewport: v }).promise;
      images.push(shrink(c, c.width, c.height));
    }
  } else chunk(f.name, await f.text());
  images = images.slice(-3);
}
function chunk(name, text) {
  for (let i = 0; i < text.length && chat.docs.length < 300; i += 1050) chat.docs.push(`[${name}]\n${text.slice(i, i + 1200)}`);
}
function retrieve(q) {
  const words = q.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || [];
  return chat.docs.map((c, i) => [words.filter(w => c.toLowerCase().includes(w)).length, i, c])
    .sort((a, b) => b[0] - a[0]).slice(0, 6).sort((a, b) => a[1] - b[1]).map(x => x[2]).join("\n\n");
}

$("files").onchange = async e => {
  $("send").disabled = true;
  const notes = [];
  for (const f of e.target.files) {
    $("status").textContent = `Reading ${f.name}…`;
    try { await addFile(f); notes.push(`Added ${f.name}`); }
    catch (err) { notes.push(`Could not read ${f.name}: ${err.message}`); }
  }
  $("status").textContent = notes.join(". ");
  e.target.value = ""; $("send").disabled = false;
};

async function send() {
  if (abort) return abort.abort();
  const q = $("msg").value.trim();
  if (!q || $("send").disabled) return;
  const remember = q.match(/^(?:please\s+)?remember(?:\s+that)?[:,]?\s+([\s\S]+)/i);
  if (remember) localStorage.setItem("facts", JSON.stringify(load("facts", "") + remember[1] + "\n"));

  const past = chat.history.slice(-10).map(m => ({ role: m.role, content: m.content.slice(0, 4000) }));
  const ctx = retrieve(q);
  const text = ctx ? `Excerpts from my documents:\n${ctx}\n\nQuestion: ${q}` : q;
  const content = images.length ? [{ type: "text", text }, ...images.map(url => ({ type: "image_url", image_url: { url } }))] : text;

  bubble("user", q); $("msg").value = "";
  const el = bubble("assistant", "Thinking…");
  const target = chat;
  abort = new AbortController(); $("send").textContent = "Stop";
  let out = "", buf = "", ok = false;
  try {
    const r = await fetch("/api/chat", { method: "POST", signal: abort.signal,
      headers: { "Content-Type": "application/json", "x-access-code": sessionStorage.code || "" },
      body: JSON.stringify({ messages: [...past, { role: "user", content }], mode: $("mode").value, facts: load("facts", "") }) });
    if (r.status === 401) sessionStorage.code = prompt("Enter the access code, then send again:") || "";
    if (!r.ok) throw new Error(await r.text());
    const reader = r.body.getReader(), dec = new TextDecoder();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const lines = buf.split("\n"); buf = lines.pop();
      for (const l of lines) {
        if (!l.startsWith("data:") || l.includes("[DONE]")) continue;
        try { out += JSON.parse(l.slice(5)).choices?.[0]?.delta?.content || ""; } catch {}
      }
      if (out) render(el, out);
      $("log").scrollTop = $("log").scrollHeight;
    }
    ok = !!out;
    if (!out) render(el, "No answer came back. Send your question again.");
  } catch (err) {
    ok = !!out;
    if (!out) { render(el, err.name === "AbortError" ? "Stopped." : err.message); $("msg").value = q; }
  }
  if (ok && target === chat) {
    if (!chat.history.length) chat.title = q.slice(0, 40);
    chat.history.push({ role: "user", content: q }, { role: "assistant", content: out });
    save();
  }
  abort = null; $("send").textContent = "Send";
}
$("send").onclick = send;
$("msg").onkeydown = e => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!abort) send(); } };
const reset = c => { abort?.abort(); chat = c; images = []; show(); };
$("new").onclick = () => reset(fresh());
$("chats").onchange = e => reset(chats.find(c => c.id == e.target.value) || chat);
$("del").onclick = () => { if (!confirm("Delete this chat?")) return; chats = chats.filter(c => c.id !== chat.id); localStorage.setItem("chats", JSON.stringify(chats)); reset(chats[0] || fresh()); };
$("mem").onclick = () => { const v = prompt("What the agent remembers about you (edit or clear):", load("facts", "")); if (v !== null) localStorage.setItem("facts", JSON.stringify(v)); };
show();
