import { useEffect, useState } from "react";
import { X, Send, CalendarCheck, Tag, FileText, CheckCircle2 } from "lucide-react";
import { api } from "../api.js";

const KINDS = [
  { value: "booking", label: "Booking", icon: CalendarCheck },
  { value: "price", label: "Price", icon: Tag, requestTabOnly: true },
  { value: "brochure", label: "Brochure", icon: FileText },
];
const SUBMIT = { booking: "Send Booking Request", price: "Send Price Request", brochure: "Request Brochure" };

/** Same look as the main site's request form. Sends an enquiry only: no booking, no payment. */
export default function EnquiryModal({ token, property, kind: initialKind, tab, defaults = {}, onClose }) {
  const [kind, setKind] = useState(initialKind);
  const [form, setForm] = useState({
    name: "", email: "", phone: "", checkIn: defaults.checkIn || "", checkOut: defaults.checkOut || "", guests: "", message: "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  useEffect(() => {
    document.body.style.overflow = "hidden";
    const esc = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", esc);
    };
  }, [onClose]);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const today = new Date().toISOString().slice(0, 10);
  const kinds = KINDS.filter((k) => !k.requestTabOnly || tab === "request");

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    if (!form.email && !form.phone) return setError("Please add an email or a phone number.");
    if (form.checkIn && form.checkOut && form.checkOut <= form.checkIn) return setError("Check-out must be after check-in.");
    setBusy(true);
    try {
      await api("/api/enquiry", { t: token, propertyId: property.id, kind, tab, ...form });
      setDone(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="enq-title">
      <div className="absolute inset-0 bg-charcoal/50 backdrop-blur-sm" onClick={onClose} />
      <div className="relative z-10 max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-3xl bg-white shadow-lift">
        <div className="flex items-center justify-between border-b border-charcoal/[0.06] px-6 py-4">
          <div>
            <h3 id="enq-title" className="font-serif text-2xl font-semibold text-charcoal">Send a Request</h3>
            <p className="text-xs text-charcoal/55">{[property.code, property.address || property.place].filter(Boolean).join(" · ")}</p>
          </div>
          <button onClick={onClose} aria-label="Close" className="flex h-9 w-9 items-center justify-center rounded-full border border-charcoal/10 text-charcoal transition hover:border-gold hover:text-gold">
            <X className="h-4 w-4" />
          </button>
        </div>

        {done ? (
          <div className="px-6 py-10 text-center">
            <CheckCircle2 className="mx-auto h-12 w-12 text-gold" />
            <p className="mt-4 text-base font-semibold">Thank you, your request was sent.</p>
            <p className="mt-1 text-sm text-charcoal/60">We'll get back to you shortly.</p>
            <button onClick={onClose} className="btn-primary mt-6">Close</button>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-4 px-6 py-5">
            {kinds.length > 1 && (
              <div className={`grid gap-2 ${kinds.length === 3 ? "grid-cols-3" : "grid-cols-2"}`}>
                {kinds.map(({ value, label, icon: Icon }) => (
                  <button type="button" key={value} onClick={() => setKind(value)}
                    className={`flex flex-col items-center gap-1.5 rounded-xl border px-2 py-3 text-sm font-medium transition ${kind === value ? "border-gold bg-gold/10 text-gold" : "border-charcoal/10 text-charcoal/70 hover:border-gold/40"}`}>
                    <Icon className="h-5 w-5" />
                    {label}
                  </button>
                ))}
              </div>
            )}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <input required value={form.name} onChange={set("name")} placeholder="Your name" autoComplete="name" className="field-luxe sm:col-span-2" />
              <input type="email" value={form.email} onChange={set("email")} placeholder="Email" autoComplete="email" className="field-luxe" />
              <input value={form.phone} onChange={set("phone")} placeholder="Phone" autoComplete="tel" className="field-luxe" />
              <label className="text-xs text-charcoal/50">Check-in
                <input type="date" min={today} value={form.checkIn} onChange={set("checkIn")} className="field-luxe mt-1" />
              </label>
              <label className="text-xs text-charcoal/50">Check-out
                <input type="date" min={form.checkIn || today} value={form.checkOut} onChange={set("checkOut")} className="field-luxe mt-1" />
              </label>
              <input type="number" min="1" max="200" value={form.guests} onChange={set("guests")} placeholder="Guests" className="field-luxe sm:col-span-2" />
            </div>
            <textarea rows={3} value={form.message} onChange={set("message")} placeholder="Anything we should know?" className="field-luxe resize-none" />
            {error && <p className="text-sm text-red-600">{error}</p>}
            <button type="submit" disabled={busy} className="btn-primary w-full py-3.5">
              <Send className="h-4 w-4" />
              {busy ? "Sending…" : SUBMIT[kind]}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
