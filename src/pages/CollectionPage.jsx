import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { BedDouble, Bath, Users, ArrowUpDown, Car, MapPin, Ruler, Lock, Send, Tag } from "lucide-react";
import { api } from "../api.js";
import Gallery from "../components/Gallery.jsx";
import EnquiryModal from "../components/EnquiryModal.jsx";

function Fact({ icon: Icon, label, value }) {
  if (value === "" || value == null) return null;
  return (
    <div className="flex items-center gap-2 rounded-xl bg-cloud px-3 py-2">
      <Icon className="h-4 w-4 shrink-0 text-gold" />
      <span className="text-xs text-charcoal/55">{label}</span>
      <span className="ml-auto text-xs font-semibold text-charcoal">{value}</span>
    </div>
  );
}

function PropertyCard({ p, priceMode, onRequest }) {
  return (
    <article className="overflow-hidden rounded-3xl bg-white shadow-card">
      <Gallery images={p.images} title={p.title} />
      <div className="space-y-4 p-5">
        <div>
          {p.code && <p className="eyebrow">{p.code}</p>}
          <h2 className="mt-1 text-lg font-bold leading-snug">{p.title}</h2>
          {p.location && (
            <p className="mt-1 flex items-center gap-1.5 text-sm text-charcoal/60">
              <MapPin className="h-3.5 w-3.5" /> {p.location}
            </p>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Fact icon={BedDouble} label="Bedrooms" value={p.bedrooms === 0 ? "Studio" : p.bedrooms} />
          <Fact icon={Bath} label="Bathrooms" value={p.bathrooms} />
          <Fact icon={Users} label="Guests" value={p.guests} />
          <Fact icon={ArrowUpDown} label="Lift" value={p.lift || "Ask"} />
          <Fact icon={Car} label="Parking" value={p.parking || "Ask"} />
          <Fact icon={Ruler} label="Size" value={p.size} />
        </div>
        {p.distance && <p className="text-xs text-charcoal/55">Congress Centre: {p.distance}</p>}
        {p.description && <p className="text-sm leading-relaxed text-charcoal/70">{p.description}</p>}
        {p.highlights.length > 0 && (
          <ul className="flex flex-wrap gap-1.5">
            {p.highlights.map((h) => (
              <li key={h} className="rounded-full border border-charcoal/10 px-2.5 py-1 text-[11px] text-charcoal/70">{h}</li>
            ))}
          </ul>
        )}
        {p.note && <p className="text-xs italic text-charcoal/60">{p.note}</p>}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-charcoal/[0.06] pt-4">
          <div>
            <p className="text-[11px] uppercase tracking-wide text-charcoal/45">Price</p>
            <p className="text-base font-bold">{priceMode === "range" && p.priceRange ? p.priceRange : "On request"}</p>
          </div>
          <div className="flex gap-2">
            {priceMode === "request" && (
              <button onClick={() => onRequest(p, "price")} className="btn-outline">
                <Tag className="h-4 w-4" /> Request price
              </button>
            )}
            <button onClick={() => onRequest(p, "booking")} className="btn-primary">
              <Send className="h-4 w-4" /> Request booking
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}

export default function CollectionPage() {
  const { token } = useParams();
  const [state, setState] = useState({ loading: true });
  const [enquiry, setEnquiry] = useState(null);

  useEffect(() => {
    let live = true;
    api(`/api/view?t=${encodeURIComponent(token)}`)
      .then((d) => live && setState({ data: d }))
      .catch((e) => live && setState({ error: e.message }));
    return () => { live = false; };
  }, [token]);

  useEffect(() => {
    if (state.data) document.title = state.data.collection.name;
  }, [state.data]);

  if (state.loading)
    return (
      <div className="mx-auto max-w-6xl px-4 py-16">
        <div className="h-8 w-64 animate-pulse rounded-full bg-mist" />
        <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => <div key={i} className="aspect-[3/4] animate-pulse rounded-3xl bg-mist" />)}
        </div>
      </div>
    );

  if (state.error)
    return (
      <div className="flex min-h-screen items-center justify-center px-6">
        <div className="max-w-sm text-center">
          <Lock className="mx-auto h-10 w-10 text-gold" />
          <p className="mt-4 text-base font-semibold">{state.error}</p>
          <p className="mt-2 text-sm text-charcoal/55">If you think this is a mistake, please ask the person who sent it for a new link.</p>
        </div>
      </div>
    );

  const { collection, recipient, properties } = state.data;
  return (
    <div className="min-h-screen">
      <header className="border-b border-charcoal/[0.06] bg-white">
        <div className="mx-auto max-w-6xl px-4 py-8 sm:py-12">
          <p className="eyebrow">Private selection</p>
          <h1 className="mt-2 text-3xl font-extrabold sm:text-4xl">{collection.name}</h1>
          {collection.intro && <p className="mt-3 max-w-2xl text-sm text-charcoal/65">{collection.intro}</p>}
          <p className="mt-4 flex items-center gap-2 text-xs text-charcoal/50">
            <Lock className="h-3.5 w-3.5" /> Prepared for {recipient}. Please don't forward this link: it opens only on your device.
          </p>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8 sm:py-12">
        <p className="mb-6 text-sm text-charcoal/55">{properties.length} {properties.length === 1 ? "property" : "properties"}</p>
        {properties.length === 0 ? (
          <p className="rounded-3xl bg-white p-10 text-center text-sm text-charcoal/55">No properties are available right now.</p>
        ) : (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {properties.map((p) => (
              <PropertyCard key={p.id} p={p} priceMode={collection.priceMode} onRequest={(prop, kind) => setEnquiry({ prop, kind })} />
            ))}
          </div>
        )}
      </main>
      <footer className="pb-10 text-center text-[11px] text-charcoal/40">Enquiries only. Nothing is booked or charged from this page.</footer>
      {enquiry && (
        <EnquiryModal token={token} property={enquiry.prop} kind={enquiry.kind} priceMode={collection.priceMode} onClose={() => setEnquiry(null)} />
      )}
    </div>
  );
}
