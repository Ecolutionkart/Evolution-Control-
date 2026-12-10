// Product lists added by Claude. Each batch is applied once.
// Normal batches only add items whose code does not exist yet; "rename" batches change name/category of existing codes.
export default [
  { id: "2026-12-10-rev", rows: [
    { name: "Chassis Protector Set", brand: "REV", cat: "Chassis", sku: "REV-CG", newCost: 35.97, salePrice: 59.95 },
    { name: "Tillett T11 VG Seat – S", brand: "Tillett", cat: "Seats", sku: "TILLET-T11VG-S", newCost: 219.95, salePrice: 299.95 },
    { name: "Tillett T11 VG Seat – Manetti", brand: "Tillett", cat: "Seats", sku: "TILLET-T11VG-MANETTI", newCost: 219.95, salePrice: 299.95 },
    { name: "Tillett T11 VG Seat – Harvey", brand: "Tillett", cat: "Seats", sku: "TILLET-T11VG-HARVEY", newCost: 219.95, salePrice: 299.95 },
  ] },
  { id: "2026-12-10-rev-en", rename: true, rows: [
    { sku: "REV-CG", name: "Chassis Protector Set", cat: "Chassis" },
    { sku: "TILLET-T11VG-S", name: "Tillett T11 VG Seat – S", cat: "Seats" },
    { sku: "TILLET-T11VG-MANETTI", name: "Tillett T11 VG Seat – Manetti", cat: "Seats" },
    { sku: "TILLET-T11VG-HARVEY", name: "Tillett T11 VG Seat – Harvey", cat: "Seats" },
  ] },
];
