// Partner draws entered by Claude from statements. Each batch is applied once (ids are stable).
const P = "2026-12-13"; // pending on the statement (photo of 12/14)
const rows = [
  [P, 14.07, "PUBLIX #707", 1], [P, 35.66, "PUBLIX #1194", 1], [P, 40.91, "KISSIMMEE MEAT PRODUC", 1], [P, 12.48, "WAWA 5155", 1],
  [P, 49.56, "PUBLIX #1194", 1], [P, 12.03, "CULVERS OF KISSIMMEE", 1], [P, 33.98, "WAWA 5155", 1], [P, 8.46, "WAWA 5155", 1],
  [P, 29.59, "PAPA JOHN'S #913", 1], [P, 13.79, "CHIPOTLE 2353", 1],
  ["2026-12-10", 36.53, "NAPA PARTS KISSIMMEE"], ["2026-12-10", 34.37, "HARBOR FREIGHT TOOLS 5"],
  ["2026-12-09", 40.29, "AUTOZONE #1234"], ["2026-12-09", 135.99, "AUTOZONE #1234"],
  ["2026-12-08", 155.24, "PUBLIX #1194"], ["2026-12-08", 69.6, "BRAVO SUPERMARKET"],
  ["2026-12-03", 90, "SQ *AMR MOTORPLEX"], ["2026-12-02", 82, "MEDPLUS RX PHARMACY"], ["2026-12-01", 4.2, "Google Workspace_theka"],
  ["2026-11-30", 80.08, "PUBLIX #1194"], ["2026-11-30", 6.12, "MCDONALD'S M7171 OF"], ["2026-11-30", 21.48, "MCDONALD'S M7171 OF"],
  ["2026-11-27", 3.56, "SEDANOS #40"], ["2026-11-27", 28.55, "PUBLIX #1194"], ["2026-11-27", 9.99, "APPLE.COM/BILL"],
  ["2026-11-26", 25.8, "HONK PARKING"], ["2026-11-26", 217.87, "GEICO *AUTO"], ["2026-11-26", 17.94, "BUC-EE'S #0047"], ["2026-11-26", 38.91, "BUC-EE'S #0047"],
  ["2026-11-25", 49.99, "WAWA 5155"], ["2026-11-23", 68.31, "PUBLIX #1194"], ["2026-11-23", 30.13, "BRAVO SUPERMARKET"],
];
export default [
  { id: "2026-12-14-tito-6718", rows: rows.map(([date, amount, note, pend], i) => ({
    id: "tito6718-" + String(i + 1).padStart(2, "0"), date, amount, partner: "Tito", company: "", method: "Cartão 6718" + (pend ? " · pendente" : ""), note,
  })) },
  { id: "2026-12-14-salary", rows: [
    { id: "tito-sal-01", date: "2026-12-01", amount: 2600, partner: "Tito", company: "", method: "Transfer (conta da Mayuri)", note: "Aluguel" },
    { id: "tito-sal-02", date: "2026-11-16", amount: 1500, partner: "Tito", company: "", method: "Transfer (conta da Mayuri)", note: "Mayuri" },
    { id: "tito-sal-03", date: "2026-11-16", amount: 180, partner: "Tito", company: "", method: "Conta da empresa", note: "T-Mobile" },
    { id: "tito-sal-04", date: "2026-11-18", amount: 150, partner: "Tito", company: "", method: "Transfer (conta da Mayuri)", note: "Mayuri" },
    { id: "tito-sal-05", date: "2026-11-30", amount: 180, partner: "Tito", company: "", method: "Conta da empresa", note: "T-Mobile" },
    { id: "tito-sal-06", date: "2026-12-04", amount: 100, partner: "Tito", company: "", method: "Transfer (conta da Mayuri)", note: "Mayuri" },
    { id: "emerson-01", date: "2026-12-14", amount: 1500, partner: "Emerson", company: "", method: "Cash", note: "Cash Brad Foley" },
  ] },
  { id: "2026-12-16", rows: [
    { id: "emerson-02", date: "2026-12-16", amount: 3000, partner: "Emerson", company: "", method: "Pagamento recebido", note: "Pagamento Augusto Nogueira" },
    { id: "emerson-03", date: "2026-12-16", amount: 2000, partner: "Emerson", company: "", method: "Transfer (Evo Scuderia)", note: "Salário Emerson" },
    { id: "emerson-04", date: "2026-12-16", amount: 2000, partner: "Emerson", company: "", method: "Transfer (Emerson Silveira)", note: "Salary Emerson" },
    { id: "tito-sal-07", date: "2026-12-16", amount: 1000, partner: "Tito", company: "", method: "Transfer (conta da Mayuri)", note: "Mayuri" },
  ] },
  { id: "2026-12-16-tito-6718", rows: [
    { id: "tito6718-33", date: "2026-12-16", amount: 7.76, partner: "Tito", company: "", method: "Cartão 6718 · pendente", note: "WAWA 5155" },
    { id: "tito6718-34", date: "2026-12-16", amount: 20.56, partner: "Tito", company: "", method: "Cartão 6718 · pendente", note: "WAWA 5155" },
  ] },
  // fix: pending charges posted (real dates; Papa John's posted with $5 tip)
  { id: "2026-12-16-fix-6718", fix: true, rows: [
    { id: "tito6718-01", date: "2026-12-15", method: "Cartão 6718" },
    { id: "tito6718-02", date: "2026-12-15", method: "Cartão 6718" },
    { id: "tito6718-03", date: "2026-12-14", method: "Cartão 6718" },
    { id: "tito6718-04", date: "2026-12-13", method: "Cartão 6718" },
    { id: "tito6718-05", date: "2026-12-13", method: "Cartão 6718" },
    { id: "tito6718-06", date: "2026-12-13", method: "Cartão 6718" },
    { id: "tito6718-07", date: "2026-12-12", method: "Cartão 6718" },
    { id: "tito6718-08", date: "2026-12-12", method: "Cartão 6718" },
    { id: "tito6718-09", date: "2026-12-12", method: "Cartão 6718", amount: 34.59 },
    { id: "tito6718-10", date: "2026-12-12", method: "Cartão 6718" }
  ] },
];
