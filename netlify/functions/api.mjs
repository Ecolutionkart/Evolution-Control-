// Team Control – API (Netlify Function v2 + Netlify Blobs)
import { getStore } from "@netlify/blobs";
import crypto from "node:crypto";
import SEEDS from "./seeds.mjs";
import DRAW_SEEDS from "./drawseeds.mjs";
import { docRoutes, publicRoutes, migrateSettings, normalizeDocs } from "./invoicing.mjs";

export const config = { path: "/api/*" };

const store = () => getStore({ name: "tkd-control", consistency: "strong" });
const SECRET = () => process.env.APP_SECRET || "dev-secret-change-me";
const json = (d, s = 200) =>
  new Response(JSON.stringify(d), { status: s, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const err = (m, s = 400) => json({ error: m }, s);
const uid = () => crypto.randomBytes(6).toString("hex");
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const int = (n) => Math.max(0, Math.round(Number(n) || 0));
const str = (s, max = 300) => String(s ?? "").trim().slice(0, max);

// ---------- auth ----------
const hashPin = (pin, salt = crypto.randomBytes(8).toString("hex")) =>
  salt + ":" + crypto.scryptSync(String(pin), salt, 32).toString("hex");
const checkPin = (pin, h) => {
  if (!h) return false;
  const [salt, hx] = h.split(":");
  const a = Buffer.from(hx, "hex"), b = crypto.scryptSync(String(pin), salt, 32);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};
const sign = (p) => {
  const b = Buffer.from(JSON.stringify(p)).toString("base64url");
  return b + "." + crypto.createHmac("sha256", SECRET()).update(b).digest("base64url");
};
const verify = (t) => {
  if (!t || !t.includes(".")) return null;
  const [b, s] = t.split(".");
  const e = crypto.createHmac("sha256", SECRET()).update(b).digest("base64url");
  if (e.length !== s.length || !crypto.timingSafeEqual(Buffer.from(e), Buffer.from(s))) return null;
  try { const p = JSON.parse(Buffer.from(b, "base64url").toString()); return p.exp > Date.now() ? p : null; } catch { return null; }
};

// ---------- data ----------
const DEF = {
  items: [], moves: [], customers: [], invoices: [], users: [], expenses: [], sims: [], draws: [],
  settings: { prefix: "TKD-", next: 1, taxRate: 0.07, company: "The Kart Depot", contact: "Evokartschool@gmail.com · +1 954-520-1080" }
};
async function load(st, k) { return (await st.get(k, { type: "json" })) ?? structuredClone(DEF[k]); }
async function save(st, k, v) { await st.setJSON(k, v); }

const isLowNew = (i) => i.newMin > 0 && i.newQty <= i.newMin;
const isLowUsed = (i) => i.usedMin > 0 && i.usedQty <= i.usedMin;
const lowKeys = (items) => new Set(items.flatMap((i) => [isLowNew(i) ? i.id + ":n" : null, isLowUsed(i) ? i.id + ":u" : null]).filter(Boolean));

async function notify(subject, message) {
  const base = process.env.URL;
  if (!base) return;
  try {
    await fetch(base + "/", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ "form-name": "alerts", subject, message }).toString()
    });
  } catch {}
}

async function alertNewLows(before, items) {
  const now = lowKeys(items);
  const fresh = [...now].filter((k) => !before.has(k));
  if (!fresh.length) return;
  const lines = fresh.map((k) => {
    const [id, side] = k.split(":");
    const i = items.find((x) => x.id === id);
    return side === "n"
      ? `NOVO – ${i.name}: ${i.newQty} em estoque (mínimo ${i.newMin}). Comprar ${Math.max(0, (i.newIdeal || i.newMin * 2) - i.newQty)}.`
      : `USADO – ${i.name}: ${i.usedQty} em estoque (mínimo ${i.usedMin}). Repor ${Math.max(0, (i.usedIdeal || i.usedMin * 2) - i.usedQty)}.`;
  });
  await notify("Team Control – estoque no mínimo", lines.join("\n"));
}

function cleanItem(b, old = {}) {
  const it = {
    id: old.id || uid(),
    name: str(b.name, 120) || old.name || "Item",
    cat: str(b.cat ?? old.cat, 60),
    sku: str(b.sku ?? old.sku, 60),
    brand: str(b.brand ?? old.brand, 60),
    newQty: int(b.newQty ?? old.newQty), newMin: int(b.newMin ?? old.newMin), newIdeal: int(b.newIdeal ?? old.newIdeal),
    newCost: r2(b.newCost ?? old.newCost), salePrice: r2(b.salePrice ?? old.salePrice),
    usedQty: int(b.usedQty ?? old.usedQty), usedMin: int(b.usedMin ?? old.usedMin), usedIdeal: int(b.usedIdeal ?? old.usedIdeal),
    usedValue: r2(b.usedValue ?? old.usedValue),
    created: old.created || Date.now(), updated: Date.now()
  };
  return it;
}

function strip(state, role) {
  if (role === "master") return state;
  if (role === "admin") { const { draws, ...rest } = state; return { ...rest, users: (state.users || []) }; }
  const items = state.items.map(({ newCost, usedValue, ...r }) => r);
  return { items, moves: state.moves.slice(-300), settings: { company: state.settings.company } };
}

function addMove(moves, m) {
  moves.push({ id: uid(), ts: Date.now(), ...m });
  if (moves.length > 5000) moves.splice(0, moves.length - 5000);
}

// ---------- handler ----------
export default async (req) => {
  const url = new URL(req.url);
  const path = url.pathname.replace(/^\/api\/?/, "").replace(/\/$/, "");
  const st = store();
  let body = {};
  if (req.method !== "GET") { try { body = await req.json(); } catch { body = {}; } }

  // login
  if (path === "login" && req.method === "POST") {
    const ip = req.headers.get("x-nf-client-connection-ip") || "x";
    const fails = (await st.get("fails", { type: "json" })) || {};
    const f = fails[ip];
    if (f && f.n >= 8 && Date.now() - f.t < 15 * 60e3) return err("Muitas tentativas. Tente em 15 minutos.", 429);
    const pin = str(body.pin, 12);
    let users = await load(st, "users");
    if (!users.length && process.env.ADMIN_PIN && pin === process.env.ADMIN_PIN) {
      users = [{ id: uid(), name: "Admin", role: "admin", pin: hashPin(pin), created: Date.now() }];
      await save(st, "users", users);
    }
    const u = users.find((x) => !x.disabled && checkPin(pin, x.pin));
    if (!u) {
      fails[ip] = { n: (f && Date.now() - f.t < 15 * 60e3 ? f.n : 0) + 1, t: Date.now() };
      await st.setJSON("fails", fails);
      await new Promise((r) => setTimeout(r, 800));
      return err("PIN inválido", 401);
    }
    if (fails[ip]) { delete fails[ip]; await st.setJSON("fails", fails); }
    const token = sign({ uid: u.id, role: u.role, name: u.name, exp: Date.now() + 30 * 864e5 });
    return json({ token, user: { id: u.id, name: u.name, role: u.role } });
  }

  // public customer link (no login)
  if (path.startsWith("public/")) {
    try {
      const r = await publicRoutes(path, req, body, url, { st, load, save });
      return r ? json(r) : err("Rota não encontrada", 404);
    } catch (e) { return err(e.message || "Erro", e.code || 400); }
  }

  const auth = verify((req.headers.get("authorization") || "").replace(/^Bearer /, ""));
  if (!auth) return err("Sessão expirada", 401);
  const users0 = await load(st, "users");
  const me = users0.find((x) => x.id === auth.uid && !x.disabled);
  if (!me) return err("Usuário sem acesso", 401);
  const master = me.role === "master";
  const admin = master || me.role === "admin";
  const need = () => { if (!admin) throw Object.assign(new Error("Somente admin"), { code: 403 }); };
  const needMaster = () => { if (!master) throw Object.assign(new Error("Somente Admin Master"), { code: 403 }); };

  try {
    // full state
    if (path === "state" && req.method === "GET") {
      const done = (await st.get("seeds", { type: "json" })) || [];
      const todo = SEEDS.filter((b) => !done.includes(b.id));
      if (todo.length) {
        const its = await load(st, "items");
        for (const b of todo) for (const r of b.rows) {
          if (b.rename) { const x = its.find((y) => y.sku === r.sku); if (x) { if (r.name) x.name = r.name; if (r.cat) x.cat = r.cat; x.updated = Date.now(); } continue; }
          if (r.sku ? its.some((x) => x.sku === r.sku) : its.some((x) => x.name.toLowerCase() === r.name.toLowerCase())) continue;
          its.push(cleanItem(r));
        }
        await save(st, "items", its);
        await st.setJSON("seeds", [...done, ...todo.map((b) => b.id)]);
      }
      // one-time: Emerson and Tito become Admin Master (keep their PINs)
      const mdone = (await st.get("masterSet", { type: "json" })) || [];
      let uch = false;
      for (const nm of ["emerson", "tito"]) {
        if (mdone.includes(nm)) continue;
        const u = users0.find((x) => x.name.trim().toLowerCase().split(/\s+/)[0] === nm);
        if (u) { u.role = "master"; mdone.push(nm); uch = true; }
      }
      // the first admin (created with ADMIN_PIN, often named "Admin") is the owner -> Master too
      if (!mdone.includes("owner")) {
        const first = users0.filter((x) => x.role === "admin" || x.role === "master").sort((p, q) => (p.created || 0) - (q.created || 0))[0];
        if (first) { first.role = "master"; mdone.push("owner"); uch = true; }
      }
      // names containing Emerson / Tito (e.g. "Admin Emerson", "Tito Edwin") also count
      for (const nm of ["emerson", "tito"]) {
        if (mdone.includes(nm + "2")) continue;
        const u = users0.find((x) => x.name.toLowerCase().includes(nm));
        if (u) { u.role = "master"; mdone.push(nm + "2"); uch = true; }
      }
      if (uch) { await save(st, "users", users0); await st.setJSON("masterSet", mdone); }
      if (me.role === "master") {
        const ddone = (await st.get("drawSeeds", { type: "json" })) || [];
        const dtodo = DRAW_SEEDS.filter((b) => !ddone.includes(b.id));
        if (dtodo.length) {
          const dr = await load(st, "draws");
          for (const b of dtodo) for (const r of b.rows) {
            const ex = dr.find((x) => x.id === r.id);
            if (b.fix) { if (ex) Object.assign(ex, r, { fixedBy: "Claude", fixedAt: Date.now() }); continue; }
            if (!ex) dr.push({ ...r, user: "Claude", created: Date.now() });
          }
          await save(st, "draws", dr);
          await st.setJSON("drawSeeds", [...ddone, ...dtodo.map((b) => b.id)]);
        }
      }
      const [items, moves, customers, invoices, settings, expenses, sims, draws] = await Promise.all(["items", "moves", "customers", "invoices", "settings", "expenses", "sims", "draws"].map((k) => load(st, k)));
      { const a = migrateSettings(settings), b = normalizeDocs(invoices); if (a) await save(st, "settings", settings); if (b) await save(st, "invoices", invoices); }
      const users = admin ? users0.map(({ pin, ...u }) => u) : [];
      const out = strip({ items, moves: moves.slice(-1500), customers, invoices, settings, users, expenses, sims, draws: me.role === "master" ? draws : [] }, me.role);
      return json({ ...out, me: { id: me.id, name: me.name, role: me.role } });
    }

    // items
    if (path === "item" && req.method === "POST") {
      need();
      const items = await load(st, "items");
      const before = lowKeys(items);
      const i = items.findIndex((x) => x.id === body.id);
      const it = cleanItem(body, i >= 0 ? items[i] : {});
      if (i >= 0) items[i] = it; else items.push(it);
      await save(st, "items", items);
      await alertNewLows(before, items);
      return json({ item: it });
    }
    if (path === "item" && req.method === "DELETE") {
      need();
      const items = (await load(st, "items")).filter((x) => x.id !== body.id);
      await save(st, "items", items);
      return json({ ok: true });
    }
    if (path === "import" && req.method === "POST") {
      need();
      const items = await load(st, "items");
      const rows = Array.isArray(body.rows) ? body.rows.slice(0, 2000) : [];
      let added = 0, updated = 0;
      for (const r of rows) {
        if (!str(r.name)) continue;
        const i = str(r.sku) ? items.findIndex((x) => x.sku === str(r.sku)) : items.findIndex((x) => !x.sku && x.name.toLowerCase() === str(r.name).toLowerCase());
        if (i >= 0) { items[i] = cleanItem(r, items[i]); updated++; } else { items.push(cleanItem(r)); added++; }
      }
      await save(st, "items", items);
      return json({ added, updated });
    }

    // stock movement: in | sale | writeoff | toTeam | adjust
    if (path === "move" && req.method === "POST") {
      const items = await load(st, "items");
      const moves = await load(st, "moves");
      const before = lowKeys(items);
      const it = items.find((x) => x.id === body.itemId);
      if (!it) return err("Item não encontrado", 404);
      const qty = int(body.qty);
      const type = body.type, side = body.side === "used" ? "used" : "new";
      if (!qty && type !== "adjust") return err("Quantidade inválida");
      const k = side === "used" ? "usedQty" : "newQty";
      if (type === "in") it[k] += qty;
      else if (type === "sale") { if (side !== "new") return err("Venda só do estoque novo"); if (it.newQty < qty) return err("Estoque insuficiente"); it.newQty -= qty; }
      else if (type === "writeoff") { if (it[k] < qty) return err("Estoque insuficiente"); it[k] -= qty; }
      else if (type === "toTeam") { if (it.newQty < qty) return err("Estoque novo insuficiente"); it.newQty -= qty; it.usedQty += qty; }
      else if (type === "adjust") { need(); it[k] = int(body.qty); }
      else return err("Tipo inválido");
      it.updated = Date.now();
      addMove(moves, { itemId: it.id, item: it.name, side: type === "toTeam" ? "new→used" : side, type, qty, note: str(body.note, 200), user: me.name });
      await save(st, "items", items);
      await save(st, "moves", moves);
      await alertNewLows(before, items);
      return json({ item: admin ? it : strip({ items: [it], moves: [], settings: {} }, "team").items[0] });
    }

    // event / mechanic expenses (admin only)
    if (path === "expense" && req.method === "POST") {
      need();
      const ex = await load(st, "expenses");
      const i = ex.findIndex((x) => x.id === body.id);
      const TYPES = ["diaria", "semana", "passagem", "hotel", "alimentacao", "pulseira"];
      const qty = Math.max(1, Number(body.qty) || 1), unit = r2(Math.max(0, Number(body.unit) || 0));
      const e = { id: i >= 0 ? ex[i].id : uid(), date: /^\d{4}-\d{2}-\d{2}$/.test(body.date || "") ? body.date : new Date().toISOString().slice(0, 10),
        event: str(body.event, 120), mechanic: str(body.mechanic, 80), type: TYPES.includes(body.type) ? body.type : "diaria",
        qty, unit, total: r2(qty * unit), note: str(body.note, 300), user: me.name, simId: i >= 0 ? ex[i].simId || null : null, created: i >= 0 ? ex[i].created : Date.now() };
      if (i >= 0) ex[i] = e; else ex.push(e);
      await save(st, "expenses", ex);
      return json({ expense: e });
    }
    // saved simulations
    if (path === "sim" && req.method === "POST") {
      need();
      const sims = await load(st, "sims");
      const i = sims.findIndex((x) => x.id === body.id);
      const n = (v) => r2(Math.max(0, Number(v) || 0));
      const d = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v || "") ? v : new Date().toISOString().slice(0, 10));
      const sim = { id: i >= 0 ? sims[i].id : uid(), name: str(body.name, 80), event: str(body.event, 120), from: d(body.from), to: d(body.to),
        hotel: n(body.hotel), pq: Math.max(1, int(body.pq) || 2), alimentacao: n(body.alimentacao), pulseira: n(body.pulseira),
        mechs: (Array.isArray(body.mechs) ? body.mechs : []).slice(0, 20).map((m) => ({ name: str(m.name, 80), mode: m.mode === "week" ? "week" : "day", diaria: n(m.diaria), qty: m.qty === null || m.qty === "" || m.qty === undefined ? null : Math.max(0, int(m.qty) || 0), passagem: n(m.passagem) })),
        total: n(body.total), launched: i >= 0 ? sims[i].launched || null : null, created: i >= 0 ? sims[i].created : Date.now(), updated: Date.now() };
      if (i >= 0) sims[i] = sim; else sims.push(sim);
      await save(st, "sims", sims);
      return json({ sim });
    }
    if (path === "sim" && req.method === "DELETE") {
      need();
      await save(st, "sims", (await load(st, "sims")).filter((x) => x.id !== body.id));
      return json({ ok: true });
    }
    // launch (or re-launch) a simulation: replaces the costs it created before
    if (path === "sim/launch" && req.method === "POST") {
      need();
      const [sims, ex] = await Promise.all([load(st, "sims"), load(st, "expenses")]);
      const sim = sims.find((x) => x.id === body.id);
      if (!sim) return err("Simulação não encontrada", 404);
      const TYPES = ["diaria", "semana", "passagem", "hotel", "alimentacao", "pulseira"];
      const keep = ex.filter((x) => x.simId !== sim.id);
      const rows = (Array.isArray(body.rows) ? body.rows : []).slice(0, 200).map((r) => {
        const qty = Math.max(1, Number(r.qty) || 1), unit = r2(Math.max(0, Number(r.unit) || 0));
        return { id: uid(), simId: sim.id, date: sim.from, event: sim.event, mechanic: str(r.mechanic, 80), type: TYPES.includes(r.type) ? r.type : "diaria",
          qty, unit, total: r2(qty * unit), note: str(r.note, 300), user: me.name, created: Date.now() };
      }).filter((r) => r.unit > 0);
      sim.launched = Date.now();
      await save(st, "expenses", [...keep, ...rows]);
      await save(st, "sims", sims);
      return json({ sim, count: rows.length });
    }
    if (path === "expense" && req.method === "DELETE") {
      need();
      await save(st, "expenses", (await load(st, "expenses")).filter((x) => x.id !== body.id));
      return json({ ok: true });
    }

    // partner draws (Admin Master only)
    if (path === "draw" && req.method === "POST") {
      needMaster();
      const dr = await load(st, "draws");
      const i = dr.findIndex((x) => x.id === body.id);
      const amount = r2(Math.max(0, Number(body.amount) || 0));
      if (!amount) return err("Valor inválido", 400);
      const old = i >= 0 ? dr[i] : {};
      const d = { id: i >= 0 ? old.id : uid(), date: /^\d{4}-\d{2}-\d{2}$/.test(body.date || "") ? body.date : new Date().toISOString().slice(0, 10),
        partner: str(body.partner, 80), company: ["TKD", "Evolution"].includes(body.company) ? body.company : "", amount,
        method: str(body.method, 40), note: str(body.note, 300), user: old.user || me.name, created: old.created || Date.now(),
        deleted: !!old.deleted, deletedBy: old.deletedBy || "", deletedAt: old.deletedAt || 0 };
      if (i >= 0) dr[i] = d; else dr.push(d);
      await save(st, "draws", dr);
      return json({ draw: d });
    }
    // delete = mark as deleted (stays visible, out of totals); restore undoes it
    if (path === "draw" && req.method === "DELETE") {
      needMaster();
      const dr = await load(st, "draws");
      const d = dr.find((x) => x.id === body.id);
      if (!d) return err("Saque não encontrado", 404);
      d.deleted = true; d.deletedBy = me.name; d.deletedAt = Date.now();
      await save(st, "draws", dr);
      return json({ ok: true });
    }
    if (path === "draw/restore" && req.method === "POST") {
      needMaster();
      const dr = await load(st, "draws");
      const d = dr.find((x) => x.id === body.id);
      if (!d) return err("Saque não encontrado", 404);
      d.deleted = false; d.restoredBy = me.name; d.restoredAt = Date.now();
      await save(st, "draws", dr);
      return json({ ok: true });
    }

    // estimates / invoices / payments / templates
    { const r = await docRoutes(path, req, body, { st, load, save, me, need, addMove, alertNewLows, lowKeys }); if (r) return json(r); }

    // customers
    if (path === "customer" && req.method === "POST") {
      need();
      const cs = await load(st, "customers");
      const i = cs.findIndex((x) => x.id === body.id);
      const c = { id: i >= 0 ? cs[i].id : uid(), name: str(body.name, 120) || "Cliente", phone: str(body.phone, 40), email: str(body.email, 120),
        address: str(body.address, 300), notes: str(body.notes, 500), created: i >= 0 ? cs[i].created : Date.now() };
      if (i >= 0) cs[i] = c; else cs.push(c);
      await save(st, "customers", cs);
      return json({ customer: c });
    }
    if (path === "customer" && req.method === "DELETE") {
      need();
      const inv = await load(st, "invoices");
      if (inv.some((x) => x.customerId === body.id)) return err("Cliente tem invoices; não pode ser apagado");
      await save(st, "customers", (await load(st, "customers")).filter((x) => x.id !== body.id));
      return json({ ok: true });
    }

    // invoices
    if (path === "invoice" && req.method === "POST") {
      need();
      const [items, moves, invoices, settings, customers] = await Promise.all(["items", "moves", "invoices", "settings", "customers"].map((k) => load(st, k)));
      const before = lowKeys(items);
      const cust = customers.find((x) => x.id === body.customerId);
      if (!cust) return err("Escolha o cliente");
      const lines = (Array.isArray(body.lines) ? body.lines : []).slice(0, 100).map((l) => ({
        itemId: l.itemId || null, desc: str(l.desc, 160), qty: int(l.qty) || 1, price: r2(l.price)
      })).filter((l) => l.desc);
      if (!lines.length) return err("Adicione pelo menos um item");
      for (const l of lines) if (l.itemId) {
        const it = items.find((x) => x.id === l.itemId);
        if (!it) return err("Item não encontrado: " + l.desc);
        if (it.newQty < l.qty) return err(`Estoque insuficiente: ${it.name} (${it.newQty})`);
      }
      const number = (settings.prefix || "TKD-") + String(settings.next || 1).padStart(4, "0");
      const sub = r2(lines.reduce((s, l) => s + l.qty * l.price, 0));
      const rate = body.noTax ? 0 : Number(settings.taxRate ?? 0.07);
      const tax = r2(sub * rate);
      const inv = { id: uid(), number, customerId: cust.id, customer: { name: cust.name, phone: cust.phone, email: cust.email, address: cust.address },
        date: str(body.date, 10) || new Date().toISOString().slice(0, 10), lines, subtotal: sub, taxRate: rate, tax, total: r2(sub + tax),
        status: "open", notes: str(body.notes, 500), user: me.name, created: Date.now() };
      for (const l of lines) if (l.itemId) {
        const it = items.find((x) => x.id === l.itemId);
        it.newQty -= l.qty; it.updated = Date.now();
        addMove(moves, { itemId: it.id, item: it.name, side: "new", type: "sale", qty: l.qty, note: number + " · " + cust.name, user: me.name, invoiceId: inv.id });
      }
      invoices.push(inv);
      settings.next = (settings.next || 1) + 1;
      await Promise.all([save(st, "items", items), save(st, "moves", moves), save(st, "invoices", invoices), save(st, "settings", settings)]);
      await alertNewLows(before, items);
      return json({ invoice: inv });
    }
    if (path === "invoice/status" && req.method === "POST") {
      need();
      const [invoices, items, moves] = await Promise.all(["invoices", "items", "moves"].map((k) => load(st, k)));
      const inv = invoices.find((x) => x.id === body.id);
      if (!inv) return err("Invoice não encontrado", 404);
      const s = body.status;
      if (!["open", "paid", "void"].includes(s)) return err("Status inválido");
      if (inv.status === "void") return err("Invoice cancelado não pode ser alterado");
      if (s === "void") {
        for (const l of inv.lines) if (l.itemId) {
          const it = items.find((x) => x.id === l.itemId);
          if (it) { it.newQty += l.qty; addMove(moves, { itemId: it.id, item: it.name, side: "new", type: "in", qty: l.qty, note: "Cancelado " + inv.number, user: me.name }); }
        }
        await Promise.all([save(st, "items", items), save(st, "moves", moves)]);
      }
      inv.status = s; inv.paidAt = s === "paid" ? Date.now() : null;
      await save(st, "invoices", invoices);
      return json({ invoice: inv });
    }

    // users (admin)
    if (path === "user" && req.method === "POST") {
      need();
      const users = await load(st, "users");
      const pin = str(body.pin, 12);
      if (body.id) {
        const u = users.find((x) => x.id === body.id);
        if (!u) return err("Usuário não encontrado", 404);
        if (u.role === "master" && !master) return err("Somente Admin Master pode alterar outro Master", 403);
        if (body.name) u.name = str(body.name, 60);
        if (body.role && u.id !== me.id) u.role = body.role === "master" && master ? "master" : body.role === "admin" || body.role === "master" ? "admin" : "team";
        if (typeof body.disabled === "boolean" && u.id !== me.id) u.disabled = body.disabled;
        if (pin) { if (!/^\d{6}$/.test(pin)) return err("PIN deve ter 6 números"); if (users.some((x) => x.id !== u.id && checkPin(pin, x.pin))) return err("PIN já usado"); u.pin = hashPin(pin); }
      } else {
        if (!/^\d{6}$/.test(pin)) return err("PIN deve ter 6 números");
        if (users.some((x) => checkPin(pin, x.pin))) return err("PIN já usado");
        users.push({ id: uid(), name: str(body.name, 60) || "Equipe", role: body.role === "master" && master ? "master" : body.role === "admin" || body.role === "master" ? "admin" : "team", pin: hashPin(pin), created: Date.now() });
      }
      await save(st, "users", users);
      return json({ users: users.map(({ pin, ...u }) => u) });
    }
    if (path === "mypin" && req.method === "POST") {
      const users = await load(st, "users");
      const pin = str(body.pin, 12);
      if (!/^\d{6}$/.test(pin)) return err("PIN deve ter 6 números");
      if (users.some((x) => x.id !== me.id && checkPin(pin, x.pin))) return err("PIN já usado");
      users.find((x) => x.id === me.id).pin = hashPin(pin);
      await save(st, "users", users);
      return json({ ok: true });
    }

    // settings
    if (path === "settings" && req.method === "POST") {
      need();
      const s = await load(st, "settings");
      if (body.prefix != null) s.prefix = str(body.prefix, 10);
      if (body.next != null) s.next = Math.max(1, int(body.next));
      if (body.taxRate != null) s.taxRate = Math.min(0.5, Math.max(0, Number(body.taxRate) || 0));
      if (body.company != null) s.company = str(body.company, 80);
      if (body.contact != null) s.contact = str(body.contact, 160);
      await save(st, "settings", s);
      return json({ settings: s });
    }

    return err("Rota não encontrada", 404);
  } catch (e) {
    return err(e.message || "Erro", e.code || 500);
  }
};
