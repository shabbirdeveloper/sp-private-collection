import { useCallback, useEffect, useState } from "react";
import { Lock, Plus, Copy, Check, Eye, EyeOff, Trash2, RotateCcw, Ban, LogOut, Power } from "lucide-react";
import { api } from "../api.js";

const call = (action, body = {}) => api("/api/admin", { action, ...body });
const fmt = (d) => (d ? new Date(d).toLocaleString() : "—");

function Toggle({ on, onChange, label }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}
      className={`relative h-6 w-11 shrink-0 rounded-full transition ${on ? "bg-gold" : "bg-charcoal/20"}`}>
      <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition ${on ? "left-[22px]" : "left-0.5"}`} />
    </button>
  );
}

function Card({ title, children, right }) {
  return (
    <section className="rounded-3xl bg-white p-5 shadow-soft sm:p-6">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-base font-bold">{title}</h2>
        {right}
      </div>
      {children}
    </section>
  );
}

function Login({ onDone }) {
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <form className="w-full max-w-sm space-y-4 rounded-3xl bg-white p-6 shadow-lift"
        onSubmit={async (e) => {
          e.preventDefault(); setErr(""); setBusy(true);
          try { await call("login", { password: pw }); onDone(); } catch (x) { setErr(x.message); } finally { setBusy(false); }
        }}>
        <Lock className="h-8 w-8 text-gold" />
        <h1 className="text-xl font-bold">Collections admin</h1>
        <input type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="Password" className="field-luxe" required />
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
  return { text: `Opened ${l.open_count}×`, tone: "text-green-700" };
}

export default function AdminPage() {
  const [authed, setAuthed] = useState(null);
  const [cols, setCols] = useState([]);
  const [colId, setColId] = useState("");
  const [d, setD] = useState(null);
  const [msg, setMsg] = useState("");
  const [newCol, setNewCol] = useState({ name: "", price_mode: "request" });
  const [codes, setCodes] = useState("");
  const [q, setQ] = useState("");
  const [results, setResults] = useState([]);
  const [link, setLink] = useState({ recipient_name: "", recipient_email: "", expires_days: "14" });
  const [newUrl, setNewUrl] = useState("");
  const [copied, setCopied] = useState(false);

  const flash = (m) => { setMsg(m); setTimeout(() => setMsg(""), 4000); };
  const fail = (e) => { if (e.status === 401) setAuthed(false); else flash(e.message); };

  const loadCols = useCallback(async () => {
    const r = await call("collections");
    setCols(r.collections);
    setColId((c) => c || r.collections[0]?.id || "");
  }, []);
  const loadDetail = useCallback(async (id) => { if (id) setD(await call("detail", { collectionId: id })); }, []);

  useEffect(() => { call("me").then(() => setAuthed(true)).catch(() => setAuthed(false)); }, []);
  useEffect(() => { if (authed) loadCols().catch(fail); }, [authed, loadCols]);
  useEffect(() => { setD(null); setNewUrl(""); loadDetail(colId).catch(fail); }, [colId, loadDetail]);

  if (authed === null) return null;
  if (!authed) return <Login onDone={() => setAuthed(true)} />;

  const act = async (action, body, reload = true) => {
    try { const r = await call(action, { collectionId: colId, ...body }); if (reload) await loadDetail(colId); return r; } catch (e) { fail(e); }
  };
  const setProp = (pid, f) => {
    setD((x) => ({ ...x, properties: x.properties.map((p) => (p.id === pid ? { ...p, ...f } : p)) }));
    return act("updateProperty", { propertyId: pid, ...f }, false);
  };
  const col = d?.collection;
  const shown = d ? d.properties.filter((p) => p.visible).length : 0;

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-extrabold">Private collections</h1>
        <div className="flex items-center gap-2">
          <select value={colId} onChange={(e) => setColId(e.target.value)} className="field-luxe w-auto py-2">
            {cols.length === 0 && <option value="">No collections yet</option>}
            {cols.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <button className="btn-outline" onClick={async () => { await call("logout"); setAuthed(false); }}><LogOut className="h-4 w-4" />Sign out</button>
        </div>
      </div>
      {msg && <p className="rounded-xl bg-gold/10 px-4 py-2 text-sm text-charcoal">{msg}</p>}

      <Card title="New collection">
        <form className="flex flex-wrap gap-2" onSubmit={async (e) => {
          e.preventDefault();
          try { const r = await call("createCollection", newCol); setNewCol({ name: "", price_mode: "request" }); await loadCols(); setColId(r.collection.id); } catch (x) { fail(x); }
        }}>
          <input required value={newCol.name} onChange={(e) => setNewCol({ ...newCol, name: e.target.value })} placeholder="e.g. Davos WEF 2027 apartments" className="field-luxe min-w-[220px] flex-1" />
          <select value={newCol.price_mode} onChange={(e) => setNewCol({ ...newCol, price_mode: e.target.value })} className="field-luxe w-auto">
            <option value="request">No price (Request price button)</option>
            <option value="range">Show a price range</option>
          </select>
          <button className="btn-primary"><Plus className="h-4 w-4" />Create</button>
        </form>
      </Card>

      {col && (
        <>
          <Card title="Settings" right={
            <button onClick={() => act("updateCollection", { active: !col.active })} className={col.active ? "btn-outline" : "btn-gold"}>
              <Power className="h-4 w-4" />{col.active ? "Page is ON: switch all off" : "Page is OFF: switch on"}
            </button>}>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs text-charcoal/55">Title
                <input defaultValue={col.name} onBlur={(e) => e.target.value !== col.name && act("updateCollection", { name: e.target.value })} className="field-luxe mt-1" />
              </label>
              <label className="text-xs text-charcoal/55">Line under the title
                <input defaultValue={col.intro || ""} onBlur={(e) => act("updateCollection", { intro: e.target.value })} className="field-luxe mt-1" />
              </label>
              <label className="text-xs text-charcoal/55">Price
                <select value={col.price_mode} onChange={(e) => act("updateCollection", { price_mode: e.target.value })} className="field-luxe mt-1">
                  <option value="request">Hidden, with a Request price button</option>
                  <option value="range">Show each property's price range</option>
                </select>
              </label>
              <label className="text-xs text-charcoal/55">Links
                <select value={col.link_mode} onChange={(e) => act("updateCollection", { link_mode: e.target.value })} className="field-luxe mt-1">
                  <option value="device">Open only on the first device that opens them</option>
                  <option value="once">Open one single time (a reload is refused)</option>
                </select>
              </label>
              <label className="flex items-center gap-3 text-sm sm:col-span-2">
                <Toggle on={col.ip_strict} onChange={(v) => act("updateCollection", { ip_strict: v })} label="Also block a different network" />
                Also refuse the link from a different internet connection (strict; phones on mobile data change IP often)
              </label>
            </div>
          </Card>

          <Card title={`Properties (${shown} shown of ${d.properties.length})`}>
            <div className="mb-4 grid gap-3 lg:grid-cols-2">
              <form className="space-y-2" onSubmit={async (e) => {
                e.preventDefault();
                const r = await act("addProperties", { codes });
                if (r) { setCodes(""); flash(`Added ${r.added}.${r.notFound.length ? ` Not found: ${r.notFound.join(", ")}` : ""}`); }
              }}>
                <textarea rows={2} value={codes} onChange={(e) => setCodes(e.target.value)} placeholder="Paste property codes, e.g. EW-01, EW-02, EW-03" className="field-luxe resize-none" />
                <button className="btn-primary"><Plus className="h-4 w-4" />Add by code</button>
              </form>
              <div className="space-y-2">
                <input value={q} placeholder="Or search by name, code or street" className="field-luxe"
                  onChange={async (e) => { setQ(e.target.value); try { setResults((await call("searchProperties", { q: e.target.value })).results); } catch (x) { fail(x); } }} />
                {results.length > 0 && q && (
                  <ul className="max-h-48 overflow-y-auto rounded-xl border border-charcoal/10">
                    {results.map((r) => (
                      <li key={r.id} className="flex items-center justify-between gap-2 border-b border-charcoal/5 px-3 py-2 text-sm last:border-0">
                        <span>{r.property_code ? <b>{r.property_code}</b> : null} {r.title}</span>
                        <button className="btn-outline px-3 py-1" onClick={() => act("addProperties", { propertyIds: [r.id] })}><Plus className="h-3.5 w-3.5" /></button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
            <div className="divide-y divide-charcoal/5">
              {d.properties.map((p) => (
                <div key={p.id} className={`grid items-center gap-3 py-3 md:grid-cols-[auto_1fr_auto] ${p.visible ? "" : "opacity-50"}`}>
                  <div className="flex items-center gap-3">
                    <Toggle on={p.visible} onChange={(v) => setProp(p.id, { visible: v })} label={`Show ${p.title}`} />
                    {p.images[0] ? <img src={p.images[0].url} alt="" className="h-12 w-16 rounded-lg object-cover" /> : <div className="h-12 w-16 rounded-lg bg-mist" />}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{p.code && <span className="text-gold">{p.code} · </span>}{p.title}</p>
                    <p className="truncate text-xs text-charcoal/50">{p.address || p.location} · {p.bedrooms} bd · {p.bathrooms} ba · {p.images.length} photos</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {col.price_mode === "range" && (
                      <input defaultValue={p.price_range} onBlur={(e) => e.target.value !== p.price_range && setProp(p.id, { price_range: e.target.value })} placeholder="Price range" className="field-luxe w-40 py-2" />
                    )}
                    <select value={p.lift_override} onChange={(e) => setProp(p.id, { lift: e.target.value, lift_override: e.target.value })} className="field-luxe w-auto py-2" aria-label="Lift">
                      <option value="">Lift: {p.lift ? `auto (${p.lift})` : "ask"}</option><option value="Yes">Lift: Yes</option><option value="No">Lift: No</option>
                    </select>
                    <input defaultValue={p.parking_override} onBlur={(e) => e.target.value !== p.parking_override && setProp(p.id, { parking: e.target.value, parking_override: e.target.value })} placeholder={`Parking${p.parking ? ` (${p.parking})` : ""}`} className="field-luxe w-36 py-2" />
                    <button aria-label="Remove from collection" className="btn-outline px-3" onClick={() => confirm(`Remove ${p.title} from this collection?`) && act("removeProperty", { propertyId: p.id })}><Trash2 className="h-4 w-4" /></button>
                  </div>
                </div>
              ))}
              {d.properties.length === 0 && <p className="py-6 text-center text-sm text-charcoal/50">No properties yet. Paste codes above.</p>}
            </div>
          </Card>

          <Card title="Links">
            <form className="flex flex-wrap gap-2" onSubmit={async (e) => {
              e.preventDefault();
              const r = await act("createLink", link);
              if (r) { setNewUrl(r.url); setCopied(false); setLink({ recipient_name: "", recipient_email: "", expires_days: link.expires_days }); }
            }}>
              <input required value={link.recipient_name} onChange={(e) => setLink({ ...link, recipient_name: e.target.value })} placeholder="Who is it for?" className="field-luxe min-w-[180px] flex-1" />
              <input type="email" value={link.recipient_email} onChange={(e) => setLink({ ...link, recipient_email: e.target.value })} placeholder="Their email (optional)" className="field-luxe min-w-[180px] flex-1" />
              <select value={link.expires_days} onChange={(e) => setLink({ ...link, expires_days: e.target.value })} className="field-luxe w-auto">
                <option value="3">Expires in 3 days</option><option value="7">7 days</option><option value="14">14 days</option><option value="30">30 days</option><option value="">Never expires</option>
              </select>
              <button className="btn-primary"><Plus className="h-4 w-4" />Make link</button>
            </form>
            {newUrl && (
              <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-gold/10 p-3">
                <code className="min-w-0 flex-1 break-all text-xs">{newUrl}</code>
                <button className="btn-gold px-3 py-1.5" onClick={() => { navigator.clipboard.writeText(newUrl); setCopied(true); }}>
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
                      <p className="font-semibold">{l.recipient_name} {l.recipient_email && <span className="font-normal text-charcoal/50">· {l.recipient_email}</span>}</p>
                      <p className="text-xs text-charcoal/50">
                        <span className={s.tone}>{s.text}</span> · first {fmt(l.first_opened_at)} · last {fmt(l.last_opened_at)}
                        {l.blocked_count > 0 && <span className="text-red-600"> · {l.blocked_count} blocked tries (last {fmt(l.last_blocked_at)})</span>}
                      </p>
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
                  <p className="font-semibold">
                    {e.kind === "price" ? "Price" : "Booking"} · {e.properties?.property_code || e.properties?.title || "property"} · {e.name}
                    {!e.emailed && <span className="ml-2 text-xs font-normal text-charcoal/50">(not emailed)</span>}
                  </p>
                  <p className="text-xs text-charcoal/55">
                    {[e.email, e.phone, e.check_in && `${e.check_in} → ${e.check_out || "?"}`, e.guests && `${e.guests} guests`, `link: ${e.pc_links?.recipient_name || "?"}`, fmt(e.created_at)].filter(Boolean).join(" · ")}
                  </p>
                  {e.message && <p className="mt-1 whitespace-pre-wrap text-charcoal/70">{e.message}</p>}
                </div>
              ))}
              {d.enquiries.length === 0 && <p className="py-4 text-center text-sm text-charcoal/50">No enquiries yet.</p>}
            </div>
          </Card>
        </>
      )}
      {!col && cols.length > 0 && <p className="text-sm text-charcoal/50">Loading…</p>}
      <p className="text-center text-[11px] text-charcoal/40"><EyeOff className="mr-1 inline h-3 w-3" />Switching a property off hides it from every link at once.</p>
    </div>
  );
}
