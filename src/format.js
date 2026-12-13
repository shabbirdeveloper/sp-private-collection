// Swiss number format: CHF 17’500
export const chf = (n) => (n == null ? "" : "CHF " + Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, "’"));

export const bedroomLabel = (n) => (n === 0 ? "Studio" : `${n} bedroom${n === 1 ? "" : "s"}`);

export const STATUS_STYLE = {
  Available: "bg-status-available/10 text-status-available border-status-available/30",
  "Prov. reserved": "bg-status-reserved/10 text-status-reserved border-status-reserved/30",
  Offered: "bg-status-offered/10 text-status-offered border-status-offered/30",
  Booked: "bg-status-booked/10 text-status-booked border-status-booked/30",
};

export const lines = (s) => String(s || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
