import { useEffect, useRef, useState } from "react";
import { ArrowUp, ArrowDown, Trash2, Upload, Loader2 } from "lucide-react";
import { api } from "../api.js";

const call = (action, body) => api("/api/admin", { action, ...body });
const TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_MB = 15;

// Sends one file to the one-time upload link the server made (same format supabase-js uses).
async function putFile(uploadUrl, file) {
  const form = new FormData();
  form.append("cacheControl", "3600");
  form.append("", file);
  const r = await fetch(uploadUrl, { method: "PUT", body: form });
  if (!r.ok) {
    let m = "";
    try { m = (await r.json()).message || ""; } catch { /* empty */ }
    throw new Error(`${file.name}: upload failed${m ? ` (${m})` : ""}.`);
  }
}

/** Brochure pages / photos of one property: upload several, reorder, delete. Stored privately. */
export default function ImageManager({ propertyId, images: initial, onChanged }) {
  const [images, setImages] = useState(initial || []);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const input = useRef(null);
  useEffect(() => setImages(initial || []), [initial]);

  const done = (property) => {
    setImages(property?.images || []);
    onChanged?.();
  };

  const upload = async (fileList) => {
    // Keep the order the files were picked in (name order), so pages 1, 2, 3 stay in sequence.
    const files = [...fileList].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    const bad = files.find((f) => !TYPES.includes(f.type) || f.size > MAX_MB * 1024 * 1024);
    if (bad) return setErr(`${bad.name}: only JPG, PNG or WebP up to ${MAX_MB} MB. Export PDF pages as images first.`);
    setErr("");
    const paths = [];
    try {
      for (let i = 0; i < files.length; i++) {
        setBusy(`Uploading ${i + 1} of ${files.length}…`);
        const { path, uploadUrl } = await call("signUpload", { propertyId, contentType: files[i].type });
        await putFile(uploadUrl, files[i]);
        paths.push(path);
      }
    } catch (e) {
      setErr(e.message);
    }
    try {
      if (paths.length) done((await call("addImages", { propertyId, paths })).property);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy("");
      if (input.current) input.current.value = "";
    }
  };

  const save = async (next) => {
    const before = images;
    setImages(next);
    setBusy("Saving…");
    try {
      done((await call("setImages", { propertyId, images: next.map((i) => ({ path: i.path, url: i.path ? undefined : i.url, label: i.label })) })).property);
    } catch (e) {
      setImages(before);
      setErr(e.message);
    } finally {
      setBusy("");
    }
  };
  const move = (i, d) => {
    const next = [...images];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    save(next);
  };

  return (
    <div className="mt-3 rounded-xl border border-charcoal/10 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-medium">Brochure pages and photos ({images.length})</p>
          <p className="text-xs text-charcoal/55">Private: only people with a valid link see them. Shown in this order. Files are sorted by name when you pick several.</p>
        </div>
        <label className={`btn-primary cursor-pointer ${busy ? "pointer-events-none opacity-60" : ""}`}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
          {busy || "Upload images"}
          <input ref={input} type="file" accept={TYPES.join(",")} multiple className="sr-only" disabled={!!busy}
            onChange={(e) => e.target.files?.length && upload(e.target.files)} />
        </label>
      </div>
      {err && <p className="mt-2 text-sm text-red-700">{err}</p>}
      {images.length > 0 && (
        <ol className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
          {images.map((img, i) => (
            <li key={img.path || img.url} className="overflow-hidden rounded-lg border border-charcoal/10 bg-cloud">
              <img src={img.url} alt={`Page ${i + 1}`} loading="lazy" className="aspect-[3/4] w-full object-cover" />
              <div className="flex items-center justify-between gap-1 p-1.5">
                <span className="px-1 text-xs text-charcoal/60">{i + 1}</span>
                <div className="flex gap-1">
                  <button type="button" aria-label={`Move page ${i + 1} earlier`} disabled={!!busy || i === 0} onClick={() => move(i, -1)} className="rounded p-1 hover:bg-white disabled:opacity-30"><ArrowUp className="h-3.5 w-3.5" /></button>
                  <button type="button" aria-label={`Move page ${i + 1} later`} disabled={!!busy || i === images.length - 1} onClick={() => move(i, 1)} className="rounded p-1 hover:bg-white disabled:opacity-30"><ArrowDown className="h-3.5 w-3.5" /></button>
                  <button type="button" aria-label={`Delete page ${i + 1}`} disabled={!!busy} onClick={() => confirm(`Delete page ${i + 1}? This can't be undone.`) && save(images.filter((_, k) => k !== i))} className="rounded p-1 text-red-700 hover:bg-white disabled:opacity-30"><Trash2 className="h-3.5 w-3.5" /></button>
                </div>
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
