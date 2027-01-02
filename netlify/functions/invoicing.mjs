// Estimates + invoices, payments, public customer link and Helcim card/ACH payments.
import crypto from "node:crypto";
import TPL_SEEDS from "./tplseeds.mjs";

const uid = () => crypto.randomBytes(6).toString("hex");
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const str = (s, max = 300) => String(s ?? "").trim().slice(0, max);
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || "");
const today = () => new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 10); // US Eastern-ish
const addDays = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const TERMS = { receipt: 0, net7: 7, net15: 15, net30: 30 };
const METHODS = ["cash", "zelle", "check", "card", "ach", "transfer", "other"];

export const ISSUERS = {
  evo: { name: "Evolution Kart School LLC", address: "4206 Eastgate dr Orlando FL", phone: "9545201080", email: "evokartschool@gmail.com" },
  tkd: { name: "The Kart Depot", address: "4206 Eastgate dr Orlando FL", phone: "9545201080", email: "evokartschool@gmail.com" },
};
const TEMPLATES = [
  { id: "tpl-pit", title: "Pit Spot /Team Fee", unit: "Day", price: 1500,
    details: "Chassis Tuning\nEngine Management\nDriver Coaching\nData Acquisition\nAnalysis\nGoPro review\nHospitality (w/ drinks, fresh fruit, snacks)\nChain lube\nWD 40\nZip ties\nRags\nBrake cleaner" },
  { id: "tpl-mech", title: "Mechanic fee", unit: "", price: 650,
    details: "Preparation day ( 1 Day )\nMechanic label 4 days\nMechanic with all costs paid\nHotel\nCatering (food) for mechanic\nPractice wrist band ( mechanic )\nFlight" },
];

// one-time settings upgrade (INV0300 / EST0098, issuers, footer, templates)
export function migrateSettings(s) {
  let ch = false;
  if (!s.zelle) { s.zelle = { email: "Evokartschool@gmail.com", name: "Evolution Kart School LLC" }; ch = true; }
  if (s.v2) return applyTplSeeds(s) || ch;
  s.prefix = "INV"; s.next = Math.max(300, Number(s.next) || 1);
  s.estPrefix = "EST"; s.estNext = 98;
  s.issuers = structuredClone(ISSUERS);
  s.footer = "Payment with credit card add 3% fee";
  s.templates = structuredClone(TEMPLATES);
  s.v2 = true;
  applyTplSeeds(s);
  return true;
}
function applyTplSeeds(s) {
  const done = s.tplSeeds || [];
  const todo = TPL_SEEDS.filter((b) => !done.includes(b.id));
  if (!todo.length) return false;
  s.templates ||= [];
  for (const b of todo) for (const r of b.rows) {
    const t = { id: r.id, title: r.title, details: r.details || "", unit: r.unit || "", price: r2(r.price), taxable: r.taxable !== false, group: r.group || "" };
    const i = s.templates.findIndex((x) => x.id === t.id);
    if (i >= 0) s.templates[i] = t; else s.templates.push(t);
  }
  s.tplSeeds = [...done, ...todo.map((b) => b.id)];
  return true;
}

export function calc(d) {
  const sub = r2(d.lines.reduce((s, l) => s + l.qty * l.price, 0));
  const disc = d.discount && d.discount.value > 0 ? r2(d.discount.type === "pct" ? sub * Math.min(100, d.discount.value) / 100 : Math.min(sub, d.discount.value)) : 0;
  const taxSub = d.lines.reduce((s, l) => s + (l.taxable === false ? 0 : l.qty * l.price), 0);
  const tax = sub > 0 ? r2((taxSub - disc * taxSub / sub) * (d.taxRate || 0)) : 0;
  const total = r2(sub - disc + tax);
  const paid = r2((d.payments || []).reduce((s, p) => s + p.amount, 0));
  Object.assign(d, { subtotal: sub, discountAmt: disc, tax, total, paid, balance: r2(total - paid) });
  if (d.kind === "invoice" && d.status !== "void") d.status = d.balance <= 0.004 && total > 0 ? "paid" : paid > 0 ? "partial" : "open";
  if (d.kind === "invoice" && d.status === "paid" && !d.paidAt) d.paidAt = Date.now();
  if (d.kind === "invoice" && d.status !== "paid") d.paidAt = null;
  return d;
}

// bring older invoices up to the new shape
export function normalizeDocs(docs) {
  let ch = false;
  for (const d of docs) {
    if (!d.kind) { d.kind = "invoice"; ch = true; }
    if (!d.token) { d.token = crypto.randomBytes(12).toString("base64url"); ch = true; }
    if (!d.payments) {
      d.payments = d.status === "paid" ? [{ id: uid(), date: new Date(d.paidAt || d.created || Date.now()).toISOString().slice(0, 10), amount: d.total, method: "other", note: "(antes da atualização)" }] : [];
      ch = true;
    }
    if (!d.history) { d.history = [{ ts: d.created || Date.now(), user: d.user || "", text: "Criado" }]; ch = true; }
    if (!d.issuer) { d.issuer = "tkd"; ch = true; }
    if (d.stockApplied === undefined) { d.stockApplied = d.kind === "invoice" && d.status !== "void"; ch = true; }
    if (d.lines.some((l) => l.details === undefined)) { d.lines.forEach((l) => { l.details ??= ""; l.unit ??= ""; }); ch = true; }
    if (d.lines.some((l) => l.taxable === undefined)) { d.lines.forEach((l) => { l.taxable ??= (d.taxRate || 0) > 0; }); if (!(d.taxRate > 0)) d.taxRate = 0; ch = true; }
    if (d.balance === undefined) { calc(d); ch = true; }
  }
  return ch;
}

const hist = (d, me, text) => { (d.history ||= []).push({ ts: Date.now(), user: me.name, text }); if (d.history.length > 200) d.history.shift(); };

function applyStock(d, items, moves, addMove, me, sign) {
  // sign -1: take from stock, +1: give back
  for (const l of d.lines) if (l.itemId) {
    const it = items.find((x) => x.id === l.itemId);
    if (!it) continue;
    it.newQty += sign * l.qty; it.updated = Date.now();
    addMove(moves, { itemId: it.id, item: it.name, side: "new", type: sign < 0 ? "sale" : "in", qty: l.qty,
      note: (sign < 0 ? "" : "Devolvido · ") + d.number + " · " + d.customer.name, user: me.name, invoiceId: d.id });
  }
}
function checkStock(lines, items, credit = []) {
  for (const l of lines) if (l.itemId) {
    const it = items.find((x) => x.id === l.itemId);
    if (!it) return "Item não encontrado: " + l.desc;
    const back = credit.filter((c) => c.itemId === l.itemId).reduce((s, c) => s + c.qty, 0);
    const need = lines.filter((x) => x.itemId === l.itemId).reduce((s, x) => s + x.qty, 0);
    if (it.newQty + back < need) return `Estoque insuficiente: ${it.name} (${it.newQty + back})`;
  }
  return null;
}
const pubDoc = (d, s) => ({
  kind: d.kind, number: d.number, date: d.date, due: d.due, terms: d.terms, status: d.status, customer: d.customer,
  issuer: { ...(s.issuers || ISSUERS)[d.issuer || "evo"], key: d.issuer || "evo" },
  lines: d.lines.map(({ desc, details, qty, unit, price }) => ({ desc, details, qty, unit, price })),
  subtotal: d.subtotal, discount: d.discount, discountAmt: d.discountAmt, taxRate: d.taxRate, tax: d.tax, total: d.total,
  paid: d.paid, balance: d.balance, deposit: d.deposit || 0, notes: d.notes,
  payments: (d.payments || []).map(({ date, amount, method }) => ({ date, amount, method })),
  zelle: s.zelle || null,
});

// ---------- admin routes ----------
export async function docRoutes(path, req, body, ctx) {
  const { st, load, save, me, need, addMove, alertNewLows, lowKeys } = ctx;

  if (path === "doc" && req.method === "POST") {
    need();
    const [items, moves, docs, settings, customers] = await Promise.all(["items", "moves", "invoices", "settings", "customers"].map((k) => load(st, k)));
    migrateSettings(settings); normalizeDocs(docs);
    const before = lowKeys(items);
    const old = body.id ? docs.find((x) => x.id === body.id) : null;
    if (body.id && !old) throw Object.assign(new Error("Documento não encontrado"), { code: 404 });
    if (old && old.status === "void") throw new Error("Documento cancelado não pode ser editado");
    const kind = old ? old.kind : body.kind === "estimate" ? "estimate" : "invoice";
    const cust = customers.find((x) => x.id === body.customerId);
    if (!cust) throw new Error("Escolha o cliente");
    const lines = (Array.isArray(body.lines) ? body.lines : []).slice(0, 100).map((l) => ({
      itemId: l.itemId || null, desc: str(l.desc, 160), details: str(l.details, 1500), qty: Math.max(0, Number(l.qty) || 0) || 1,
      unit: str(l.unit, 20), price: r2(l.price), taxable: body.noTax ? false : l.taxable !== false,
    })).filter((l) => l.desc);
    if (!lines.length) throw new Error("Adicione pelo menos um item");
    const date = isDate(body.date) ? body.date : today();
    const terms = TERMS[body.terms] !== undefined ? body.terms : body.terms === "date" ? "date" : "receipt";
    const due = terms === "date" ? (isDate(body.due) ? body.due : date) : addDays(date, TERMS[terms]);
    const dType = body.discount && body.discount.type === "pct" ? "pct" : "amt";
    const d = old || { id: uid(), kind, token: crypto.randomBytes(12).toString("base64url"), payments: [], history: [], created: Date.now(), user: me.name, stockApplied: false };
    const stockNow = kind === "invoice";
    if (stockNow) {
      const e = checkStock(lines, items, d.stockApplied ? d.lines : []);
      if (e) throw new Error(e);
    }
    if (d.stockApplied) applyStock(d, items, moves, addMove, me, +1);
    Object.assign(d, {
      issuer: body.issuer === "tkd" ? "tkd" : "evo", customerId: cust.id,
      customer: { name: cust.name, phone: cust.phone, email: cust.email, address: cust.address },
      date, terms, due, lines, discount: { type: dType, value: Math.max(0, Number(body.discount && body.discount.value) || 0) },
      taxRate: Number(settings.taxRate ?? 0.07), deposit: r2(Math.max(0, Number(body.deposit) || 0)),
      notes: str(body.notes, 800), updated: Date.now(),
    });
    if (!old) {
      d.number = kind === "estimate" ? (settings.estPrefix || "EST") + String(settings.estNext || 1).padStart(4, "0")
        : (settings.prefix || "INV") + String(settings.next || 1).padStart(4, "0");
      if (kind === "estimate") settings.estNext = (settings.estNext || 1) + 1; else settings.next = (settings.next || 1) + 1;
      d.status = "open";
      if (body.fromEstimate) {
        const est = docs.find((x) => x.id === body.fromEstimate && x.kind === "estimate");
        if (est) { est.status = "converted"; est.convertedTo = d.id; hist(est, me, "Convertido em " + d.number); d.fromEstimate = est.id; d.fromNumber = est.number; }
      }
      hist(d, me, d.fromNumber ? "Criado a partir de " + d.fromNumber : "Criado");
      docs.push(d);
    } else hist(d, me, "Editado");
    if (stockNow) { applyStock(d, items, moves, addMove, me, -1); d.stockApplied = true; } else d.stockApplied = false;
    calc(d);
    await Promise.all([save(st, "items", items), save(st, "moves", moves), save(st, "invoices", docs), save(st, "settings", settings)]);
    await alertNewLows(before, items);
    return { doc: d, settings };
  }

  if (path === "doc/payment" && (req.method === "POST" || req.method === "DELETE")) {
    need();
    const docs = await load(st, "invoices"); normalizeDocs(docs);
    const d = docs.find((x) => x.id === body.id);
    if (!d || d.kind !== "invoice") throw Object.assign(new Error("Invoice não encontrado"), { code: 404 });
    if (d.status === "void") throw new Error("Invoice cancelado");
    if (req.method === "POST") {
      const amount = r2(body.amount);
      if (!(amount > 0)) throw new Error("Valor inválido");
      const method = METHODS.includes(body.method) ? body.method : "other";
      d.payments.push({ id: uid(), date: isDate(body.date) ? body.date : today(), amount, method, note: str(body.note, 200), user: me.name });
      hist(d, me, `Pagamento ${amount.toFixed(2)} (${method})`);
    } else {
      const p = d.payments.find((x) => x.id === body.paymentId);
      if (!p) throw Object.assign(new Error("Pagamento não encontrado"), { code: 404 });
      d.payments = d.payments.filter((x) => x.id !== p.id);
      hist(d, me, `Pagamento removido ${p.amount.toFixed(2)}`);
    }
    calc(d);
    await save(st, "invoices", docs);
    return { doc: d };
  }

  if (path === "doc/status" && req.method === "POST") {
    need();
    const [docs, items, moves] = await Promise.all(["invoices", "items", "moves"].map((k) => load(st, k)));
    normalizeDocs(docs);
    const d = docs.find((x) => x.id === body.id);
    if (!d) throw Object.assign(new Error("Documento não encontrado"), { code: 404 });
    if (body.status === "void") {
      if (d.status === "void") return { doc: d };
      if (d.stockApplied) { applyStock(d, items, moves, addMove, me, +1); d.stockApplied = false; }
      d.status = "void"; hist(d, me, "Cancelado");
    } else if (body.status === "open" && d.kind === "estimate" && d.status !== "converted") {
      d.status = "open"; hist(d, me, "Reaberto");
    } else throw new Error("Status inválido");
    calc(d);
    await Promise.all([save(st, "invoices", docs), save(st, "items", items), save(st, "moves", moves)]);
    return { doc: d };
  }

  if (path === "template" && (req.method === "POST" || req.method === "DELETE")) {
    need();
    const s = await load(st, "settings"); migrateSettings(s);
    s.templates ||= [];
    if (req.method === "DELETE") s.templates = s.templates.filter((t) => t.id !== body.id);
    else {
      const t = { id: body.id || uid(), title: str(body.title, 160), details: str(body.details, 1500), unit: str(body.unit, 20), price: r2(body.price), taxable: body.taxable !== false, group: str(body.group, 120) };
      if (!t.title) throw new Error("Título?");
      const i = s.templates.findIndex((x) => x.id === t.id);
      if (i >= 0) s.templates[i] = t; else s.templates.push(t);
    }
    await save(st, "settings", s);
    return { settings: s };
  }

  if (path === "customers/bulk" && req.method === "POST") {
    need();
    const cs = await load(st, "customers");
    let added = 0, updated = 0;
    const digits = (p) => String(p || "").replace(/\D/g, "").slice(-10);
    for (const r of (Array.isArray(body.rows) ? body.rows : []).slice(0, 500)) {
      const name = str(r.name, 120); if (!name) continue;
      const c = cs.find((x) => (digits(r.phone) && digits(x.phone) === digits(r.phone)) || (r.email && x.email && x.email.toLowerCase() === str(r.email).toLowerCase()) || x.name.toLowerCase() === name.toLowerCase());
      if (c) { if (!c.phone && r.phone) c.phone = str(r.phone, 40); if (!c.email && r.email) c.email = str(r.email, 120); if (!c.address && r.address) c.address = str(r.address, 300); updated++; }
      else { cs.push({ id: uid(), name, phone: str(r.phone, 40), email: str(r.email, 120), address: str(r.address, 300), notes: "", created: Date.now() }); added++; }
    }
    await save(st, "customers", cs);
    return { added, updated, customers: cs };
  }

  if (path === "invoicing/settings" && req.method === "POST") {
    need();
    const s = await load(st, "settings"); migrateSettings(s);
    if (body.estPrefix != null) s.estPrefix = str(body.estPrefix, 10);
    if (body.estNext != null) s.estNext = Math.max(1, Math.round(Number(body.estNext) || 1));
    if (body.footer != null) s.footer = str(body.footer, 500);
    if (body.zelle) s.zelle = { email: str(body.zelle.email, 120), name: str(body.zelle.name, 120) };
    for (const k of ["evo", "tkd"]) if (body.issuers && body.issuers[k]) {
      const v = body.issuers[k];
      s.issuers[k] = { name: str(v.name, 80), address: str(v.address, 160), phone: str(v.phone, 40), email: str(v.email, 120) };
    }
    await save(st, "settings", s);
    return { settings: s };
  }
  return null;
}

// ---------- public (customer link, no login) ----------
const hashOk = (data, secret, hash) => {
  const json = JSON.stringify(data);
  const ascii = json.replace(/[\u007f-\uffff]/g, (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
  const slashes = ascii.replace(/\//g, "\\/");
  return [json, ascii, slashes].some((v) => crypto.createHash("sha256").update(v + secret).digest("hex") === String(hash || "").toLowerCase());
};

export async function publicRoutes(path, req, body, url, ctx) {
  const { st, load, save } = ctx;
  if (!path.startsWith("public/")) return null;
  const id = body.id || url.searchParams.get("id"), t = body.t || url.searchParams.get("t");
  const docs = await load(st, "invoices"); normalizeDocs(docs);
  const d = docs.find((x) => x.id === id);
  if (!d || !t || t.length !== d.token.length || !crypto.timingSafeEqual(Buffer.from(t), Buffer.from(d.token))) throw Object.assign(new Error("Link inválido"), { code: 404 });
  const settings = await load(st, "settings"); migrateSettings(settings);
  const payEnabled = !!process.env.HELCIM_API_TOKEN && d.kind === "invoice" && d.status !== "void" && d.balance > 0;

  if (path === "public/doc" && req.method === "GET") return { doc: pubDoc(d, settings), payEnabled, footer: settings.footer };

  if (path === "public/pay/init" && req.method === "POST") {
    if (!payEnabled) throw new Error("Pagamento indisponível");
    const amount = body.mode === "deposit" && d.deposit > 0 && d.paid < d.deposit ? r2(Math.min(d.deposit - d.paid, d.balance)) : d.balance;
    const r = await fetch("https://api.helcim.com/v2/helcim-pay/initialize", {
      method: "POST",
      headers: { accept: "application/json", "content-type": "application/json", "api-token": process.env.HELCIM_API_TOKEN },
      body: JSON.stringify({ paymentType: "purchase", amount, currency: "USD", paymentMethod: "cc-ach", hasConvenienceFee: 1 }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.checkoutToken) throw new Error("Helcim: " + (j.errors ? JSON.stringify(j.errors) : r.status));
    const ses = (await st.get("paysessions", { type: "json" })) || {};
    for (const k of Object.keys(ses)) if (Date.now() - ses[k].created > 2 * 3600e3) delete ses[k];
    ses[j.checkoutToken] = { docId: d.id, amount, secret: j.secretToken, created: Date.now() };
    await st.setJSON("paysessions", ses);
    return { checkoutToken: j.checkoutToken, amount };
  }

  if (path === "public/pay/confirm" && req.method === "POST") {
    const ses = (await st.get("paysessions", { type: "json" })) || {};
    const s = ses[body.checkoutToken];
    if (!s || s.docId !== d.id) throw new Error("Sessão de pagamento expirada");
    const data = body.data || {};
    if (!hashOk(data, s.secret, body.hash)) throw new Error("Pagamento não confirmado (assinatura)");
    const txn = String(data.transactionId || "");
    if (!d.payments.some((p) => p.txn && p.txn === txn)) {
      const charged = r2(data.amount);
      const applied = r2(Math.min(s.amount, charged || s.amount));
      const ach = !!data.bankToken || String(data.type || "").toLowerCase().includes("ach");
      d.payments.push({ id: uid(), date: today(), amount: applied, method: ach ? "ach" : "card", txn,
        fee: r2(Math.max(0, charged - applied)), note: "Helcim " + (ach ? "ACH" : (data.cardType || "card") + " " + (data.cardNumber || "")).trim() + (txn ? " · #" + txn : ""), user: "Cliente (link)" });
      hist(d, { name: "Cliente (link)" }, `Pagamento online ${applied.toFixed(2)}${charged > applied ? ` + taxa ${(charged - applied).toFixed(2)}` : ""}`);
      calc(d);
      await save(st, "invoices", docs);
    }
    delete ses[body.checkoutToken];
    await st.setJSON("paysessions", ses);
    return { doc: pubDoc(d, settings), payEnabled: d.balance > 0 && !!process.env.HELCIM_API_TOKEN };
  }
  return null;
}
