/* Shared estimate/invoice renderer (HTML preview + PDF) for Team Control and the customer page. */
(function () {
  const money = (n) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n || 0);
  const dfmt = (d) => { if (!d) return ""; const [y, m, dd] = d.split("-"); return `${m}/${dd}/${y}`; };
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const qtyTxt = (l) => (Number.isInteger(l.qty) ? l.qty : l.qty.toFixed(2)) + (l.unit ? " " + l.unit : "");
  const TERMS = { receipt: "Due on receipt", net7: "Net 7", net15: "Net 15", net30: "Net 30" };
  const logoUrl = (doc) => (doc.issuer && doc.issuer.key === "tkd" ? "/tkd.webp" : "/evo.webp");

  function rows(doc) {
    const out = [["SUBTOTAL", money(doc.subtotal)]];
    if (doc.discountAmt > 0) out.push([doc.discount && doc.discount.type === "pct" ? `DISCOUNT (${doc.discount.value}%)` : "DISCOUNT", "-" + money(doc.discountAmt)]);
    if (doc.taxRate > 0) out.push([`TAX (${Math.round(doc.taxRate * 1000) / 10}%)`, money(doc.tax)]);
    out.push(["TOTAL", "USD " + money(doc.total), "big"]);
    if (doc.kind === "invoice" && doc.paid > 0) { out.push(["PAID", "-" + money(doc.paid)]); out.push(["BALANCE DUE", "USD " + money(doc.balance), "big"]); }
    if (doc.kind === "invoice" && doc.deposit > 0 && doc.paid < doc.deposit) out.push(["DEPOSIT REQUESTED", money(doc.deposit - doc.paid)]);
    return out;
  }
  // payment options shown on open invoices: Zelle + online link (card/ACH via Helcim)
  const payOpts = (doc) => {
    if (doc.kind !== "invoice" || doc.status === "void" || !(doc.balance > 0)) return null;
    const z = doc.zelle || {};
    return { zelle: z.email ? z : null, link: doc.link || "" };
  };
  const title = (doc) => (doc.kind === "estimate" ? "ESTIMATE" : "INVOICE");
  const headAmount = (doc) => (doc.kind === "invoice" && doc.paid > 0 ? ["BALANCE DUE", doc.balance] : ["TOTAL", doc.total]);

  function html(doc, footer) {
    const is = doc.issuer || {};
    const [hl, hv] = headAmount(doc);
    return `<div class="tkdoc" style="background:#fff;color:#333;font:14px/1.45 Inter,Helvetica,Arial,sans-serif;padding:22px;border-radius:12px">
 <div style="display:flex;gap:14px;align-items:flex-start;flex-wrap:wrap">
  <img src="${logoUrl(doc)}" alt="" style="width:150px;max-width:38%;height:auto">
  <div style="flex:1;min-width:150px"><div style="font-size:18px;font-weight:600;color:#333">${esc(is.name)}</div>
   <div style="color:#555;font-size:13px">${esc(is.address)}<br>${esc(is.phone)}<br>${esc(is.email)}</div></div>
  <div style="text-align:right;font-size:12px;color:#555;min-width:120px">
   <div style="font-weight:700;letter-spacing:.04em">${title(doc)}</div><div style="font-size:14px;color:#333">${esc(doc.number)}</div>
   <div style="font-weight:700;margin-top:6px">DATE</div><div style="font-size:14px;color:#333">${dfmt(doc.date)}</div>
   ${doc.kind === "invoice" ? `<div style="font-weight:700;margin-top:6px">DUE</div><div style="font-size:14px;color:#333">${doc.terms === "receipt" || !doc.terms ? "On receipt" : dfmt(doc.due)}</div>` : ""}
   <div style="font-weight:700;margin-top:6px">${hl}</div><div style="font-size:14px;color:#333">USD ${money(hv)}</div>
   ${doc.kind === "invoice" && doc.status === "paid" ? `<div style="margin-top:6px;color:#0a8f6f;font-weight:800;font-size:15px">PAID</div>` : ""}
   ${doc.status === "void" ? `<div style="margin-top:6px;color:#999;font-weight:800;font-size:15px">VOID</div>` : ""}
  </div></div>
 <hr style="border:0;border-top:1px solid #c9d3dd;margin:14px 0">
 <div style="font-size:12px;font-weight:700;color:#555">TO</div>
 <div style="font-size:18px;color:#333">${esc(doc.customer.name)}</div>
 <div style="font-size:13px;color:#555">${esc([doc.customer.phone, doc.customer.email].filter(Boolean).join(" · "))}${doc.customer.address ? "<br>" + esc(doc.customer.address) : ""}</div>
 <table style="width:100%;border-collapse:collapse;margin-top:14px;font-size:13px">
  <thead><tr style="border-top:2px solid #111;border-bottom:2px solid #111"><th style="text-align:left;padding:8px 0;font-size:11px">DESCRIPTION</th><th style="text-align:right;font-size:11px">RATE</th><th style="text-align:right;font-size:11px;padding-left:8px">QTY</th><th style="text-align:right;font-size:11px;padding-left:8px">AMOUNT</th></tr></thead>
  <tbody>${doc.lines.map((l) => `<tr style="border-bottom:1px dashed #ccc;vertical-align:top"><td style="padding:8px 0"><b>${esc(l.desc)}</b>${l.details ? `<div style="color:#555;white-space:pre-line">${esc(l.details)}</div>` : ""}</td>
   <td style="text-align:right;padding:8px 0;white-space:nowrap">${money(l.price)}</td><td style="text-align:right;padding:8px 0 8px 8px;white-space:nowrap">${esc(qtyTxt(l))}</td><td style="text-align:right;padding:8px 0 8px 8px;white-space:nowrap">${money(l.qty * l.price)}</td></tr>`).join("")}</tbody></table>
 <div style="margin-left:auto;width:min(300px,100%);margin-top:10px;font-size:13px">${rows(doc).map(([a, b, big]) => `<div style="display:flex;justify-content:space-between;padding:4px 0;${big ? "border-top:1px solid #bbb;font-size:16px;font-weight:700;color:#111;padding-top:7px" : "color:#555"}"><span>${a}</span><span>${b}</span></div>`).join("")}</div>
 ${(() => { const o = payOpts(doc); if (!o) return ""; return `<div style="margin-top:16px;border:1.5px solid #0a0e3a;border-radius:10px;padding:12px 14px">
  <div style="font-size:12px;font-weight:700;letter-spacing:.04em;color:#0a0e3a">PAYMENT OPTIONS</div>
  ${o.zelle ? `<div style="margin-top:8px"><b>1. Zelle</b><br>${esc(o.zelle.email)}<br>${esc(o.zelle.name)}</div>` : ""}
  ${o.link ? `<div style="margin-top:10px"><b>${o.zelle ? "2. " : ""}Credit/debit card or ACH (bank)</b><br><a href="${esc(o.link)}" style="display:inline-block;margin-top:6px;background:#19a974;color:#fff;text-decoration:none;font-weight:700;padding:8px 16px;border-radius:8px">Pay online</a><div style="font-size:11px;color:#666;margin-top:4px;word-break:break-all">${esc(o.link)}</div></div>` : ""}
 </div>`; })()}
 ${(doc.payments || []).length && doc.kind === "invoice" ? `<div style="margin-top:12px;font-size:12px;color:#555"><b>PAYMENTS</b>${doc.payments.map((p) => `<div>${dfmt(p.date)} · ${money(p.amount)}</div>`).join("")}</div>` : ""}
 ${doc.notes || footer ? `<p style="margin-top:16px;color:#444;white-space:pre-line">${esc(doc.notes || footer)}</p>` : ""}
</div>`;
  }

  // ---- PDF (jsPDF, loaded on demand) ----
  let jsPdfP = null;
  const loadJsPdf = () => jsPdfP || (jsPdfP = new Promise((ok, no) => {
    if (window.jspdf) return ok(window.jspdf);
    const s = document.createElement("script");
    s.src = "https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js";
    s.onload = () => ok(window.jspdf); s.onerror = () => { jsPdfP = null; no(new Error("PDF library did not load")); };
    document.head.appendChild(s);
  }));
  const logoCache = {};
  const logoPng = (url) => logoCache[url] || (logoCache[url] = new Promise((ok) => {
    const im = new Image(); im.crossOrigin = "anonymous";
    im.onload = () => { const c = document.createElement("canvas"); c.width = im.naturalWidth; c.height = im.naturalHeight; const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0); ok({ data: c.toDataURL("image/png"), w: c.width, h: c.height }); };
    im.onerror = () => ok(null); im.src = url;
  }));

  async function pdf(doc, footer) {
    const [{ jsPDF }, logo] = await Promise.all([loadJsPdf(), logoPng(logoUrl(doc))]);
    const p = new jsPDF({ unit: "pt", format: "letter" });
    const W = 612, H = 792, M = 40, R = W - M;
    const is = doc.issuer || {};
    const grey = () => p.setTextColor(85, 85, 85), dark = () => p.setTextColor(40, 40, 40);
    let y = M;
    if (logo) { const lw = 150, lh = lw * logo.h / logo.w; p.addImage(logo.data, "PNG", M, y, lw, lh); }
    p.setFont("helvetica", "normal"); p.setFontSize(16); dark(); p.text(is.name || "", 205, y + 14);
    p.setFontSize(10); grey(); [is.address, is.phone, is.email].filter(Boolean).forEach((s, i) => p.text(s, 205, y + 32 + i * 14));
    const [hl, hv] = headAmount(doc);
    const right = [[title(doc), doc.number], ["DATE", dfmt(doc.date)]];
    if (doc.kind === "invoice") right.push(["DUE", doc.terms === "receipt" || !doc.terms ? "On receipt" : dfmt(doc.due)]);
    right.push([hl, "USD " + money(hv)]);
    let ry = y + 6;
    for (const [a, b] of right) { p.setFont("helvetica", "bold"); p.setFontSize(8.5); grey(); p.text(a, R, ry, { align: "right" }); p.setFont("helvetica", "normal"); p.setFontSize(10.5); dark(); p.text(b, R, ry + 13, { align: "right" }); ry += 31; }
    if (doc.kind === "invoice" && doc.status === "paid") { p.setFont("helvetica", "bold"); p.setFontSize(13); p.setTextColor(10, 143, 111); p.text("PAID", R, ry + 4, { align: "right" }); ry += 18; }
    if (doc.status === "void") { p.setFont("helvetica", "bold"); p.setFontSize(13); p.setTextColor(150, 150, 150); p.text("VOID", R, ry + 4, { align: "right" }); ry += 18; }
    y = Math.max(y + 100, ry + 4);
    p.setDrawColor(201, 211, 221); p.setLineWidth(1); p.line(M, y, R, y); y += 22;
    p.setFont("helvetica", "bold"); p.setFontSize(8.5); grey(); p.text("TO", M, y); y += 18;
    p.setFont("helvetica", "normal"); p.setFontSize(14); dark(); p.text(doc.customer.name || "", M, y); y += 15;
    p.setFontSize(9.5); grey();
    const cinfo = [doc.customer.phone, doc.customer.email].filter(Boolean).join(" · ");
    if (cinfo) { p.text(cinfo, M, y); y += 13; }
    if (doc.customer.address) { p.text(p.splitTextToSize(doc.customer.address, 320), M, y); y += 13; }
    y += 14;
    const cRate = 430, cQty = 490, colDesc = 360;
    const header = () => {
      p.setDrawColor(17, 17, 17); p.setLineWidth(1.2); p.line(M, y, R, y);
      p.setFont("helvetica", "bold"); p.setFontSize(8.5); dark();
      p.text("DESCRIPTION", M, y + 15); p.text("RATE", cRate, y + 15, { align: "right" }); p.text("QTY", cQty, y + 15, { align: "right" }); p.text("AMOUNT", R, y + 15, { align: "right" });
      y += 23; p.line(M, y, R, y); y += 16;
    };
    const newPage = () => { p.addPage(); y = M; header(); };
    header();
    for (const l of doc.lines) {
      const titleL = p.setFont("helvetica", "bold").setFontSize(10).splitTextToSize(l.desc, colDesc);
      const det = l.details ? p.setFont("helvetica", "normal").setFontSize(9.5).splitTextToSize(l.details, colDesc) : [];
      const need = titleL.length * 13 + det.length * 12.5 + 14;
      if (y + Math.min(need, 200) > H - M) newPage();
      p.setFont("helvetica", "bold"); p.setFontSize(10); dark(); p.text(titleL, M, y);
      p.setFont("helvetica", "normal"); p.setFontSize(10);
      p.text(money(l.price), cRate, y, { align: "right" }); p.text(qtyTxt(l), cQty, y, { align: "right" }); p.text(money(l.qty * l.price), R, y, { align: "right" });
      y += titleL.length * 13;
      p.setFontSize(9.5); grey();
      for (const d of det) { if (y > H - M) newPage(); p.text(d, M, y); y += 12.5; }
      y += 2; p.setDrawColor(200, 200, 200); p.setLineWidth(0.6); p.setLineDashPattern([2, 2], 0); p.line(M, y, R, y); p.setLineDashPattern([], 0); y += 16;
    }
    const tr = rows(doc);
    if (y + tr.length * 22 + 60 > H - M) { p.addPage(); y = M; }
    y += 4;
    for (const [a, b, big] of tr) {
      if (big) { p.setDrawColor(190, 190, 190); p.setLineWidth(0.8); p.line(330, y - 10, R, y - 10); y += 4; }
      p.setFont("helvetica", big ? "bold" : "bold"); p.setFontSize(big ? 9 : 8.5); grey(); p.text(a, 330, y);
      p.setFont("helvetica", big ? "bold" : "normal"); p.setFontSize(big ? 14 : 10); dark(); p.text(b, R, y, { align: "right" });
      y += big ? 26 : 20;
    }
    const o = payOpts(doc);
    if (o) {
      const boxH = 22 + (o.zelle ? 46 : 0) + (o.link ? 62 : 0);
      if (y + boxH + 10 > H - M) { p.addPage(); y = M; }
      y += 6; const top = y;
      p.setDrawColor(10, 14, 58); p.setLineWidth(1.2); p.roundedRect(M, top, R - M, boxH, 6, 6, "S");
      y = top + 18; p.setFont("helvetica", "bold"); p.setFontSize(9); p.setTextColor(10, 14, 58); p.text("PAYMENT OPTIONS", M + 12, y);
      if (o.zelle) {
        y += 18; p.setFont("helvetica", "bold"); p.setFontSize(10.5); dark(); p.text("1. Zelle", M + 12, y);
        p.setFont("helvetica", "normal"); p.setFontSize(10); p.text(o.zelle.email + "  ·  " + o.zelle.name, M + 70, y);
        y += 28;
      } else y += 10;
      if (o.link) {
        p.setFont("helvetica", "bold"); p.setFontSize(10.5); dark(); p.text((o.zelle ? "2. " : "") + "Credit/debit card or ACH (bank)", M + 12, y);
        const bx = M + 12, by = y + 8, bw = 110, bh = 24;
        p.setFillColor(25, 169, 116); p.roundedRect(bx, by, bw, bh, 5, 5, "F");
        p.setTextColor(255, 255, 255); p.setFontSize(11); p.text("Pay online", bx + bw / 2, by + 16, { align: "center" });
        p.link(bx, by, bw, bh, { url: o.link });
        p.setFont("helvetica", "normal"); p.setFontSize(8); p.setTextColor(26, 82, 200);
        p.textWithLink(o.link.length > 95 ? o.link.slice(0, 92) + "..." : o.link, bx + bw + 10, by + 15, { url: o.link });
        y = by + bh + 12;
      }
      y = top + boxH + 8;
    }
    const note = doc.notes || footer;
    if (note) { y += 10; p.setFont("helvetica", "normal"); p.setFontSize(10); p.setTextColor(60, 60, 60); for (const s of p.splitTextToSize(note, R - M)) { if (y > H - M) { p.addPage(); y = M; } p.text(s, M, y); y += 13; } }
    const n = p.getNumberOfPages();
    if (n > 1) for (let i = 1; i <= n; i++) { p.setPage(i); p.setFontSize(8); grey(); p.text(`${doc.number} · ${i}/${n}`, R, H - 20, { align: "right" }); }
    return p.output("blob");
  }

  window.TKDoc = { html, pdf, money, dfmt, TERMS };
})();
