import { useCallback, useEffect, useState } from "react";
import { Lock, Plus, Copy, Check, Eye, EyeOff, Trash2, RotateCcw, Ban, LogOut, Power, Pencil, X } from "lucide-react";
import { api } from "../api.js";
import { chf, bedroomLabel, STATUS_STYLE } from "../format.js";
import ImageManager from "../components/ImageManager.jsx";

const call = (action, body = {}) => api("/api/admin", { action, ...body });
const fmt = (d) => (d ? new Date(d).toLocaleString() : "—");
const TABS = [
  { id: "request", label: "Price request" },
  { id: "range", label: "Price range" },
  { id: "price", label: "Price" },
];
const STATUSES = ["Available", "Prov. reserved", "Offered", "Booked"];
const KIND = { booking: "Booking", price: "Price", brochure: "Brochure" };

function Toggle({ on, onChange, label }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}
      className={`relative h-6 w-11 shrink-0 rounded-full transition ${on ? "bg-status-available" : "bg-charcoal/20"}`}>
      <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition ${on ? "left-[22px]" : "left-0.5"}`} />
    </button>
  );
}

function Card({ title, children, right }) {
  return (
    <section className="rounded-2xl bg-white p-5 shadow-soft sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-serif text-2xl font-semibold">{title}</h2>
        {right}
      </div>
      {children}
    </section>
  );
}

function Status({ s }) {
  return <span className={`border px-1.5 py-0.5 text-[10px] font-medium uppercase ${STATUS_STYLE[s] || STATUS_STYLE.Booked}`}>{s}</span>;
}

const priceText = (p) =>
  [p.price != null && chf(p.price), p.priceLow != null && `${chf(p.priceLow)} – ${chf(p.priceHigh ?? p.priceLow).replace("CHF ", "")}`]
    .filter(Boolean).join(" · ") || "no price";

function Login({ onDone }) {
  const [pw, setPw] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <form className="w-full max-w-sm space-y-4 rounded-2xl bg-white p-6 shadow-lift"
        onSubmit={async (e) => {
          e.preventDefault(); setErr(""); setBusy(true);
          try { await call("login", { password: pw }); onDone(); } catch (x) { setErr(x.message); } finally { setBusy(false); }
        }}>
        <Lock className="h-8 w-8" />
        <h1 className="font-serif text-3xl font-semibold">Collections admin</h1>
        <div className="relative">
          <input type={showPw ? "text" : "password"} autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)}
            placeholder="Password" aria-label="Password" className="field-luxe pr-12" required />
          <button type="button" onClick={() => setShowPw((v) => !v)} aria-label={showPw ? "Hide password" : "Show password"} aria-pressed={showPw}
            className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-charcoal/55 transition hover:text-charcoal">
            {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>
        {err && <p className="text-sm text-red-600">{err}</p>}
        <button disabled={busy} className="btn-primary w-full py-3">{busy ? "Signing in…" : "Sign in"}</button>
      </form>
    </div>
  );
}

function linkStatus(l) {
  if (l.revoked) return { text: "Switched off", tone: "text-red-600" };
  if (l.expires_at && new Date(l.expires_at) < new Date()) return { text: "Expired", tone: "text-charcoal/50" };
  if (!l.first_opened_at) return { text: "Not opened yet", tone: "text-charcoal/60" };
  return { text: `Opened ${l.open_count}×`, tone: "text-status-available" };
}

function TabPicker({ value, onChange, enabled }) {
  // value null = every tab that is on for the collection.
  const sel = value || TABS.map((t) => t.id);
  const flip = (id) => {
    const next = sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id];
    if (!next.length) return;
    onChange(next.length === TABS.length ? null : TABS.map((t) => t.id).filter((x) => next.includes(x)));
  };
  return (
    <div className="flex flex-wrap gap-1.5">
      {TABS.map((t) => (
        <button type="button" key={t.id} onClick={() => flip(t.id)} aria-pressed={sel.includes(t.id)}
          title={enabled[t.id] ? "" : "This tab is switched off for the whole page"}
          className={`border px-2.5 py-1 text-xs transition ${sel.includes(t.id) ? "border-charcoal bg-charcoal text-white" : "border-charcoal/15 text-charcoal/60"} ${enabled[t.id] ? "" : "line-through opacity-60"}`}>
          {t.label}
        </button>
      ))}
    </div>
  );
}

const EMPTY = { code: "", pos: "", address: "", place: "Davos Platz", walk_min: "", by_public_transport: false, car_min: "", bedrooms: 0, bathrooms: "1", lift: "", parking: "", status: "Available", price_chf: "", price_low_chf: "", price_high_chf: "", brochure_pages: "", brochure_url: "", note: "" };
const toForm = (p) => ({
  code: p.code, pos: p.pos ?? "", address: p.address, place: p.place, walk_min: p.walkMin ?? "", by_public_transport: p.byPublicTransport,
  car_min: p.carMin ?? "", bedrooms: p.bedrooms, bathrooms: p.bathrooms, lift: p.lift, parking: p.parking, status: p.status,
  price_chf: p.price ?? "", price_low_chf: p.priceLow ?? "", price_high_chf: p.priceHigh ?? "", brochure_pages: p.brochurePages ?? "",
  brochure_url: p.brochure_url || "", note: p.property_note || "",
});

// Defined outside PropertyForm so inputs keep focus while typing.
function L({ label, children, wide }) {
  return <label className={`text-xs text-charcoal/55 ${wide ? "sm:col-span-2 lg:col-span-4" : ""}`}>{label}{children}</label>;
}

function PropertyForm({ initial, onSave, onCancel, property, onImagesChanged }) {
  const [f, setF] = useState(initial);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  return (
    <div className="rounded-xl bg-cloud p-4">
    <form className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
      onSubmit={async (e) => { e.preventDefault(); setBusy(true); try { await onSave(f); } finally { setBusy(false); } }}>
      <L label="Code"><input required value={f.code} onChange={set("code")} className="field-luxe mt-1" /></L>
      <L label="Serial No."><input type="number" min="0" value={f.pos} onChange={set("pos")} className="field-luxe mt-1" /></L>
      <L label="Street and number"><input value={f.address} onChange={set("address")} className="field-luxe mt-1" /></L>
      <L label="Place">
        <input list="pc-places" value={f.place} onChange={set("place")} className="field-luxe mt-1" />
        <datalist id="pc-places"><option value="Davos Platz" /><option value="Davos Dorf" /><option value="Davos Wolfgang" /><option value="Davos Frauenkirch" /></datalist>
      </L>
      <L label="Bedrooms (0 = studio)"><input type="number" min="0" max="20" value={f.bedrooms} onChange={set("bedrooms")} className="field-luxe mt-1" /></L>
      <L label="Bathrooms"><input value={f.bathrooms} onChange={set("bathrooms")} placeholder="1, 2, 1+WC" className="field-luxe mt-1" /></L>
      <L label="Walk to Congress (min)"><input type="number" min="0" value={f.walk_min} onChange={set("walk_min")} className="field-luxe mt-1" /></L>
      <L label="Car to Congress (min)"><input type="number" min="0" value={f.car_min} onChange={set("car_min")} className="field-luxe mt-1" /></L>
      <label className="flex items-center gap-2 text-xs text-charcoal/70"><input type="checkbox" checked={f.by_public_transport} onChange={set("by_public_transport")} />Walk time is by bus</label>
      <L label="Lift">
        <select value={f.lift} onChange={set("lift")} className="field-luxe mt-1"><option value="">On request</option><option>Yes</option><option>No</option></select>
      </L>
      <L label="Parking"><input value={f.parking} onChange={set("parking")} placeholder="empty = on request" className="field-luxe mt-1" /></L>
      <L label="Status">
        <select value={f.status} onChange={set("status")} className="field-luxe mt-1">{STATUSES.map((s) => <option key={s}>{s}</option>)}</select>
      </L>
      <L label="Price (CHF, Price tab)"><input type="number" min="0" value={f.price_chf} onChange={set("price_chf")} className="field-luxe mt-1" /></L>
      <L label="Range from (CHF)"><input type="number" min="0" value={f.price_low_chf} onChange={set("price_low_chf")} className="field-luxe mt-1" /></L>
      <L label="Range to (CHF)"><input type="number" min="0" value={f.price_high_chf} onChange={set("price_high_chf")} className="field-luxe mt-1" /></L>
      <L label="Brochure pages"><input type="number" min="0" value={f.brochure_pages} onChange={set("brochure_pages")} className="field-luxe mt-1" /></L>
      <L label="Brochure link (only you see it)" wide><input value={f.brochure_url} onChange={set("brochure_url")} placeholder="https://…" className="field-luxe mt-1" /></L>
      <L label="Note on the card" wide><input value={f.note} onChange={set("note")} className="field-luxe mt-1" /></L>
      <div className="flex gap-2 sm:col-span-2 lg:col-span-4">
        <button disabled={busy} className="btn-primary">{busy ? "Saving…" : "Save property"}</button>
        <button type="button" className="btn-outline" onClick={onCancel}><X className="h-4 w-4" />{property ? "Close" : "Cancel"}</button>
      </div>
    </form>
    {property
      ? <ImageManager propertyId={property.id} images={property.images} onChanged={onImagesChanged} />
      : <p className="mt-3 text-xs text-charcoal/55">Save the property first, then press edit to upload its brochure pages and photos.</p>}
    </div>
  );
}

export default function AdminPage() {
  const [authed, setAuthed] = useState(null);
  const [cols, setCols] = useState([]);
  const [colId, setColId] = useState("");
  const [d, setD] = useState(null);
  const [allProps, setAllProps] = useState([]);
  const [editing, setEditing] = useState(null); // property id, "new" or null
  const [msg, setMsg] = useState("");
  const [newCol, setNewCol] = useState("");
  const [codes, setCodes] = useState("");
  const [link, setLink] = useState({ recipient_name: "", recipient_email: "", expires_days: "14", tabs: null });
  const [newUrl, setNewUrl] = useState("");
  const [copied, setCopied] = useState(false);

  const flash = (m) => { setMsg(m); setTimeout(() => setMsg(""), 5000); };
  const fail = (e) => { if (e.status === 401) setAuthed(false); else flash(e.message); };

  const loadCols = useCallback(async () => {
    const r = await call("collections");
    setCols(r.collections);
    setColId((c) => c || r.collections[0]?.id || "");
  }, []);
  const loadDetail = useCallback(async (id) => { if (id) setD(await call("detail", { collectionId: id })); }, []);
  const loadProps = useCallback(async () => setAllProps((await call("properties")).properties), []);

  useEffect(() => { call("me").then(() => setAuthed(true)).catch(() => setAuthed(false)); }, []);
  useEffect(() => { if (authed) { loadCols().catch(fail); loadProps().catch(fail); } }, [authed, loadCols, loadProps]);
  useEffect(() => { setD(null); setNewUrl(""); loadDetail(colId).catch(fail); }, [colId, loadDetail]);

  if (authed === null) return null;
  if (!authed) return <Login onDone={() => setAuthed(true)} />;

  const act = async (action, body, reload = true) => {
    try { const r = await call(action, { collectionId: colId, ...body }); if (reload) await loadDetail(colId); return r; } catch (e) { fail(e); }
  };
  const setVisible = (pid, visible) => {
    setD((x) => ({ ...x, properties: x.properties.map((p) => (p.id === pid ? { ...p, visible } : p)) }));
    return act("updateCollectionProperty", { propertyId: pid, visible }, false);
  };
  const saveProperty = async (propertyId, f) => {
    try {
      await call("saveProperty", { ...f, propertyId: propertyId === "new" ? undefined : propertyId });
      setEditing(null);
      await loadProps();
      if (colId) await loadDetail(colId);
      flash("Property saved.");
    } catch (e) { fail(e); }
  };
  // After an upload or reorder: refresh lists quietly (the open form keeps its own state).
  const refreshImages = () => { loadProps().catch(fail); if (colId) loadDetail(colId).catch(fail); };
  const col = d?.collection;
  const enabled = col ? { request: col.tab_request, range: col.tab_range, price: col.tab_price } : {};
  const shown = d ? d.properties.filter((p) => p.visible).length : 0;
  const inCol = new Set(d?.properties.map((p) => p.id) || []);

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-serif text-4xl font-semibold">Private collections</h1>
        <div className="flex items-center gap-2">
          <select value={colId} onChange={(e) => setColId(e.target.value)} className="field-luxe w-auto py-2" aria-label="Collection">
            {cols.length === 0 && <option value="">No collections yet</option>}
            {cols.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <button className="btn-outline" onClick={async () => { await call("logout"); setAuthed(false); }}><LogOut className="h-4 w-4" />Sign out</button>
        </div>
      </div>
      {msg && <p className="rounded-xl bg-white px-4 py-2 text-sm shadow-soft" role="status">{msg}</p>}

      <Card title="New collection">
        <form className="flex flex-wrap gap-2" onSubmit={async (e) => {
          e.preventDefault();
          try { const r = await call("createCollection", { name: newCol }); setNewCol(""); await loadCols(); setColId(r.collection.id); } catch (x) { fail(x); }
        }}>
          <input required value={newCol} onChange={(e) => setNewCol(e.target.value)} placeholder="e.g. Davos · WEF 2027" className="field-luxe min-w-[220px] flex-1" />
          <button className="btn-primary"><Plus className="h-4 w-4" />Create</button>
        </form>
      </Card>

      {col && (
        <>
          <Card title="Page settings" right={
            <button onClick={() => act("updateCollection", { active: !col.active })} className={col.active ? "btn-outline" : "btn-primary"}>
              <Power className="h-4 w-4" />{col.active ? "Page is ON: switch off" : "Page is OFF: switch on"}
            </button>}>
            <div className="mb-5 rounded-xl border border-charcoal/10 p-4">
              <p className="mb-3 text-sm font-medium">Tabs on the page (switch one off and it disappears for everyone at once)</p>
              <div className="flex flex-wrap gap-6">
                {TABS.map((t) => (
                  <label key={t.id} className="flex items-center gap-3 text-sm">
                    <Toggle on={enabled[t.id]} onChange={(v) => act("updateCollection", { [`tab_${t.id}`]: v })} label={`Tab ${t.label}`} />
                    {t.label}
                  </label>
                ))}
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs text-charcoal/55">Title
                <input defaultValue={col.name} onBlur={(e) => e.target.value !== col.name && act("updateCollection", { name: e.target.value })} className="field-luxe mt-1" />
              </label>
              <label className="text-xs text-charcoal/55">Line under the title
                <input defaultValue={col.intro || ""} onBlur={(e) => e.target.value !== (col.intro || "") && act("updateCollection", { intro: e.target.value })} className="field-luxe mt-1" />
              </label>
              <label className="text-xs text-charcoal/55">Stay line
                <input defaultValue={col.stay_label || ""} onBlur={(e) => e.target.value !== (col.stay_label || "") && act("updateCollection", { stay_label: e.target.value })} className="field-luxe mt-1" />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-xs text-charcoal/55">Form check-in
                  <input type="date" defaultValue={col.check_in || ""} onBlur={(e) => act("updateCollection", { check_in: e.target.value })} className="field-luxe mt-1" />
                </label>
                <label className="text-xs text-charcoal/55">Form check-out
                  <input type="date" defaultValue={col.check_out || ""} onBlur={(e) => act("updateCollection", { check_out: e.target.value })} className="field-luxe mt-1" />
                </label>
              </div>
              <label className="text-xs text-charcoal/55">Links
                <select value={col.link_mode} onChange={(e) => act("updateCollection", { link_mode: e.target.value })} className="field-luxe mt-1">
                  <option value="device">Open only on the first device that opens them</option>
                  <option value="once">Open one single time (a reload is refused)</option>
                </select>
              </label>
              <div className="space-y-2 pt-5">
                <label className="flex items-center gap-3 text-sm">
                  <Toggle on={col.show_address} onChange={(v) => act("updateCollection", { show_address: v })} label="Show street and number" />
                  Show street and number
                </label>
                <label className="flex items-center gap-3 text-sm">
                  <Toggle on={col.ip_strict} onChange={(v) => act("updateCollection", { ip_strict: v })} label="Also block a different network" />
                  Also refuse a different internet connection (strict)
                </label>
              </div>
              {[["notes", "Notes on every tab"], ["price_notes", "Notes on the Price range and Price tabs"], ["range_notes", "Notes on the Price range tab only"]].map(([k, label]) => (
                <label key={k} className="text-xs text-charcoal/55 sm:col-span-2">{label} (one per line)
                  <textarea rows={2} defaultValue={col[k] || ""} onBlur={(e) => e.target.value !== (col[k] || "") && act("updateCollection", { [k]: e.target.value })} className="field-luxe mt-1 resize-y" />
                </label>
              ))}
            </div>
          </Card>

          <Card title={`Properties on this page (${shown} shown of ${d.properties.length})`} right={
            <div className="flex gap-2">
              <button className="btn-outline px-3 py-1.5" onClick={() => act("setAllVisible", { visible: true })}><Eye className="h-4 w-4" />Show all</button>
              <button className="btn-outline px-3 py-1.5" onClick={() => confirm("Hide every property on this page?") && act("setAllVisible", { visible: false })}><EyeOff className="h-4 w-4" />Hide all</button>
            </div>}>
            <form className="mb-4 flex flex-wrap gap-2" onSubmit={async (e) => {
              e.preventDefault();
              const r = await act("addProperties", { codes });
              if (r) { setCodes(""); flash(`Added ${r.added}.${r.notFound.length ? ` Not found: ${r.notFound.join(", ")}` : ""}`); }
            }}>
              <input value={codes} onChange={(e) => setCodes(e.target.value)} placeholder="Paste property codes, e.g. DQ189DP, CA113DP" className="field-luxe min-w-[220px] flex-1" />
              <button className="btn-primary"><Plus className="h-4 w-4" />Add by code</button>
              <button type="button" className="btn-outline" onClick={async () => { const r = await act("addProperties", { all: true }); if (r) flash(`Added ${r.added}.`); }}>Add all</button>
            </form>
            <div className="divide-y divide-charcoal/5">
              {d.properties.map((p) => (
                <div key={p.id} className={`grid items-center gap-3 py-3 md:grid-cols-[auto_1fr_auto] ${p.visible ? "" : "opacity-50"}`}>
                  <div className="flex items-center gap-3">
                    <Toggle on={p.visible} onChange={(v) => setVisible(p.id, v)} label={`Show ${p.code}`} />
                    {p.images[0] ? <img src={p.images[0].url} alt="" className="h-12 w-16 rounded-md object-cover" /> : <div className="h-12 w-16 rounded-md bg-mist" />}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">
                      <span className="text-charcoal/50">{String(p.pos ?? "").padStart(2, "0")} · {p.code} · </span>{p.address} <Status s={p.status} />
                    </p>
                    <p className="truncate text-xs text-charcoal/50">{p.place} · {bedroomLabel(p.bedrooms)} · {p.bathrooms} bath · {priceText(p)} · {p.images.length} photos</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button aria-label={`Edit ${p.code}`} className="btn-outline px-3" onClick={() => setEditing(p.id)}><Pencil className="h-4 w-4" /></button>
                    <button aria-label={`Remove ${p.code} from this page`} className="btn-outline px-3" onClick={() => confirm(`Remove ${p.code} from this page? The property itself stays.`) && act("removeProperty", { propertyId: p.id })}><Trash2 className="h-4 w-4" /></button>
                  </div>
                  {editing === p.id && (
                    <div className="md:col-span-3">
                      <PropertyForm initial={toForm(p)} property={p} onImagesChanged={refreshImages} onSave={(f) => saveProperty(p.id, f)} onCancel={() => setEditing(null)} />
                    </div>
                  )}
                </div>
              ))}
              {d.properties.length === 0 && <p className="py-6 text-center text-sm text-charcoal/50">No properties yet. Paste codes above or press Add all.</p>}
            </div>
          </Card>

          <Card title="Private links">
            <form className="space-y-3" onSubmit={async (e) => {
              e.preventDefault();
              const r = await act("createLink", link);
              if (r) { setNewUrl(r.url); setCopied(false); setLink({ ...link, recipient_name: "", recipient_email: "" }); }
            }}>
              <div className="flex flex-wrap gap-2">
                <input required value={link.recipient_name} onChange={(e) => setLink({ ...link, recipient_name: e.target.value })} placeholder="Who is it for?" className="field-luxe min-w-[180px] flex-1" />
                <input type="email" value={link.recipient_email} onChange={(e) => setLink({ ...link, recipient_email: e.target.value })} placeholder="Their email (optional)" className="field-luxe min-w-[180px] flex-1" />
                <select value={link.expires_days} onChange={(e) => setLink({ ...link, expires_days: e.target.value })} className="field-luxe w-auto" aria-label="Expiry">
                  <option value="3">Expires in 3 days</option><option value="7">7 days</option><option value="14">14 days</option><option value="30">30 days</option><option value="">Never expires</option>
                </select>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-xs text-charcoal/55">Tabs this person sees:</span>
                <TabPicker value={link.tabs} enabled={enabled} onChange={(tabs) => setLink({ ...link, tabs })} />
                <button className="btn-primary ml-auto"><Plus className="h-4 w-4" />Make link</button>
              </div>
            </form>
            {newUrl && (
              <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-cloud p-3">
                <code className="min-w-0 flex-1 break-all text-xs">{newUrl}</code>
                <button className="btn-primary px-3 py-1.5" onClick={() => { navigator.clipboard.writeText(newUrl); setCopied(true); }}>
                  {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}{copied ? "Copied" : "Copy"}
                </button>
                <p className="w-full text-[11px] text-charcoal/60">Copy it now: for safety it can't be shown again. Don't open it yourself, or it will lock to your device.</p>
              </div>
            )}
            <div className="mt-4 divide-y divide-charcoal/5">
              {d.links.map((l) => {
                const s = linkStatus(l);
                return (
                  <div key={l.id} className="flex flex-wrap items-center gap-3 py-3 text-sm">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">{l.recipient_name} {l.recipient_email && <span className="font-normal text-charcoal/50">· {l.recipient_email}</span>}</p>
                      <p className="text-xs text-charcoal/50">
                        <span className={s.tone}>{s.text}</span> · first {fmt(l.first_opened_at)} · last {fmt(l.last_opened_at)}
                        {l.expires_at && ` · expires ${fmt(l.expires_at)}`}
                        {l.blocked_count > 0 && <span className="text-red-600"> · {l.blocked_count} blocked tries (last {fmt(l.last_blocked_at)})</span>}
                      </p>
                      <div className="mt-1.5"><TabPicker value={l.tabs} enabled={enabled} onChange={(tabs) => act("updateLink", { linkId: l.id, tabs })} /></div>
                    </div>
                    {l.first_opened_at && !l.revoked && (
                      <button className="btn-outline px-3 py-1.5" title="Let it open again on a new device" onClick={() => confirm("Unlock this link so the next device that opens it owns it?") && act("resetLink", { linkId: l.id })}><RotateCcw className="h-4 w-4" />Reset device</button>
                    )}
                    <button className={l.revoked ? "btn-outline px-3 py-1.5" : "btn-outline px-3 py-1.5 hover:border-red-500 hover:text-red-600"} onClick={() => act("revokeLink", { linkId: l.id, revoked: !l.revoked })}>
                      {l.revoked ? <><Eye className="h-4 w-4" />Switch on</> : <><Ban className="h-4 w-4" />Switch off</>}
                    </button>
                  </div>
                );
              })}
              {d.links.length === 0 && <p className="py-4 text-center text-sm text-charcoal/50">No links yet.</p>}
            </div>
          </Card>

          <Card title={`Enquiries (${d.enquiries.length})`}>
            <div className="divide-y divide-charcoal/5">
              {d.enquiries.map((e) => (
                <div key={e.id} className="py-3 text-sm">
                  <p className="font-medium">
                    {KIND[e.kind] || e.kind} · {e.pc_properties?.code || "property"} {e.pc_properties?.address && `(${e.pc_properties.address})`} · {e.name}
                    {!e.emailed && <span className="ml-2 text-xs font-normal text-charcoal/50">(not emailed)</span>}
                  </p>
                  <p className="text-xs text-charcoal/55">
                    {[e.email, e.phone, e.check_in && `${e.check_in} → ${e.check_out || "?"}`, e.guests && `${e.guests} guests`, e.tab && `tab: ${TABS.find((t) => t.id === e.tab)?.label || e.tab}`, `link: ${e.pc_links?.recipient_name || "?"}`, fmt(e.created_at)].filter(Boolean).join(" · ")}
                  </p>
                  {e.message && <p className="mt-1 whitespace-pre-wrap text-charcoal/70">{e.message}</p>}
                </div>
              ))}
              {d.enquiries.length === 0 && <p className="py-4 text-center text-sm text-charcoal/50">No enquiries yet.</p>}
            </div>
          </Card>
        </>
      )}

      <Card title={`All properties (${allProps.length})`} right={<button className="btn-primary" onClick={() => setEditing("new")}><Plus className="h-4 w-4" />New property</button>}>
        {editing === "new" && <div className="mb-4"><PropertyForm initial={EMPTY} onSave={(f) => saveProperty("new", f)} onCancel={() => setEditing(null)} /></div>}
        <div className="divide-y divide-charcoal/5">
          {allProps.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center gap-3 py-2.5 text-sm">
              <p className="min-w-0 flex-1 truncate">
                <span className="text-charcoal/50">{String(p.pos ?? "").padStart(2, "0")} · {p.code} · </span>{p.address}, {p.place} <Status s={p.status} />
                <span className="ml-2 text-xs text-charcoal/50">{priceText(p)}{col && !inCol.has(p.id) ? " · not on this page" : ""}</span>
              </p>
              <button aria-label={`Edit ${p.code}`} className="btn-outline px-3 py-1.5" onClick={() => setEditing(`all-${p.id}`)}><Pencil className="h-4 w-4" /></button>
              <button aria-label={`Delete ${p.code}`} className="btn-outline px-3 py-1.5 hover:border-red-500 hover:text-red-600"
                onClick={async () => { if (confirm(`Delete ${p.code} everywhere? This removes it from every page and can't be undone.`)) { try { await call("deleteProperty", { propertyId: p.id }); await loadProps(); if (colId) await loadDetail(colId); } catch (e) { fail(e); } } }}>
                <Trash2 className="h-4 w-4" />
              </button>
              {editing === `all-${p.id}` && <div className="w-full"><PropertyForm initial={toForm(p)} property={p} onImagesChanged={refreshImages} onSave={(f) => saveProperty(p.id, f)} onCancel={() => setEditing(null)} /></div>}
            </div>
          ))}
          {allProps.length === 0 && <p className="py-4 text-center text-sm text-charcoal/50">No properties yet. Run supabase/seed_davos_2027.sql, or add one here.</p>}
        </div>
      </Card>
      <p className="text-center text-[11px] text-charcoal/40"><EyeOff className="mr-1 inline h-3 w-3" />Switching a property or a tab off hides it from every link at once.</p>
    </div>
  );
}
