// Service templates added by Claude (applied once per batch; same id = update).
const KART = "Race Weekend\nIncluded\nChain protector\nData bracket\nBumper Saver\nPedal Kit";
export default [
  { id: "2026-12-31-a", rows: [
    { id: "tpl-pit", title: "Pit Spot /Team Fee", unit: "Day", price: 1500, taxable: true,
      details: "Chassis Tuning\nEngine Management\nDriver Coaching\nData Acquisition\nAnalysis\nGoPro review\nHospitality (w/ drinks, fresh fruit, snacks)\nCleaning supplies included." },
    { id: "tpl-mech", title: "Mechanic fee", unit: "Day", price: 2500, taxable: false,
      details: "Preparation day ( 1 Day )\nMechanic label 4 days\nMechanic with all costs paid\nHotel\nCatering (food) for mechanic\nPractice wrist band\nFlight" },
    { id: "tpl-otk27", title: "OTK Tony Kart 2027", unit: "", price: 1250, taxable: false, details: KART },
    { id: "tpl-otk26", title: "OTK Tony Kart 2026", unit: "", price: 1250, taxable: false, details: KART },
    { id: "tpl-parolin", title: "Go kart Parolin", unit: "", price: 500, taxable: false, details: KART },
    { id: "tpl-iame-mini", title: "Motor IAME Mini Swift", unit: "", price: 750, taxable: false, details: "Skusa Winter Series" },
  ] },
];
