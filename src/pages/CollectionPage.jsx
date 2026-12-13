import { useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { BedDouble, Bath, Footprints, Car, ArrowUpDown, ParkingSquare, Lock, Send, Tag, FileText, ArrowUp, ArrowDown, ShieldAlert, Bus } from "lucide-react";
import { api } from "../api.js";
import BrochureViewer from "../components/BrochureViewer.jsx";
import EnquiryModal from "../components/EnquiryModal.jsx";
import { chf, bedroomLabel, STATUS_STYLE, lines } from "../format.js";

const SORTS = [
  { id: "serial", label: "Serial No." },
  { id: "alpha", label: "Alphabetical" },
  { id: "walk", label: "Walking distance" },
  { id: "place", label: "Platz / Dorf" },
  { id: "price", label: "Price", priced: true },
];

const priceOf = (p, tab) => (tab === "price" ? p.price : tab === "range" ? p.priceLow : null);

function sortProps(list, sort, dir, tab) {
  const m = dir === "asc" ? 1 : -1;
  const num = (v) => (v == null ? Infinity : v);
  const key = {
    serial: (p) => num(p.pos),
    alpha: (p) => (p.address || p.code).toLowerCase(),
    walk: (p) => num(p.walkMin),
    place: (p) => `${p.place.toLowerCase()}|${String(num(p.pos)).padStart(6, "0")}`,
    price: (p) => num(priceOf(p, tab)),
  }[sort];
  return list.slice().sort((a, b) => {
    const x = key(a), y = key(b);
    if (x === y) return num(a.pos) - num(b.pos);
    return (x > y ? 1 : -1) * m;
  });
}

function Fact({ icon: Icon, children }) {
  if (children === "" || children == null) return null;
  return (
    <li className="flex items-center gap-1.5 text-[13px] text-charcoal/75">
      <Icon className="h-3.5 w-3.5 shrink-0 text-charcoal/45" aria-hidden="true" />
      <span>{children}</span>
    </li>
  );
}

function Price({ p, tab }) {
  if (tab === "price")
    return p.price != null ? <p className="font-serif text-2xl font-semibold">{chf(p.price)}</p> : <p className="text-sm text-charcoal/55">Price on request</p>;
  if (tab === "range")
    return p.priceLow != null ? (
      <p className="font-serif text-2xl font-semibold">
        {chf(p.priceLow)} <span className="text-charcoal/40">–</span> {chf(p.priceHigh ?? p.priceLow).replace("CHF ", "")}
      </p>
    ) : (
      <p className="text-sm text-charcoal/55">Price on request</p>
    );
  return <p className="font-serif text-xl font-semibold italic text-charcoal/70">Price on request</p>;
}

function PropertyCard({ p, tab, onRequest, onOpen }) {
  return (
    <article className="flex flex-col overflow-hidden border border-charcoal/10 bg-white">
      {p.images.length ? (
        <button type="button" onClick={() => onOpen(p)} className="group relative block aspect-[4/3] w-full overflow-hidden bg-cloud"
          aria-label={`Open brochure for ${p.code}`}>
          <img src={p.images[0].url} alt="" loading="lazy" draggable={false} className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.02]" />
          <span className="absolute bottom-3 left-3 bg-white/95 px-2.5 py-1 text-[11px] font-medium uppercase tracking-wide text-charcoal">
            {p.images.length} {p.images.length === 1 ? "page" : "pages"}
          </span>
        </button>
      ) : (
        // Slot for brochure pages: upload them in admin to fill it.
        <div className="flex aspect-[4/3] flex-col items-center justify-center gap-2 bg-cloud text-center text-charcoal/45">
          <FileText className="h-7 w-7" aria-hidden="true" />
          <p className="px-6 text-xs">Photos are in the brochure{p.brochurePages ? ` (${p.brochurePages} pages)` : ""}.</p>
        </div>
      )}
      <div className="flex flex-1 flex-col gap-4 p-5">
        <div className="flex items-start justify-between gap-3">
          <p className="font-serif text-lg font-semibold text-charcoal/50">No. {String(p.pos ?? "").padStart(2, "0")}</p>
          <span className={`whitespace-nowrap border px-2 py-0.5 text-[11px] font-medium uppercase tracking-wide ${STATUS_STYLE[p.status] || STATUS_STYLE.Booked}`}>
            {p.status}
          </span>
        </div>
        <div>
          <h2 className="font-serif text-[22px] font-semibold leading-tight">
            <span className="mr-1.5 font-sans text-[13px] font-medium tracking-wide text-charcoal/55">{p.code}</span>
            {p.address || p.place}
          </h2>
          {p.address && <p className="mt-1 text-sm text-charcoal/60">{p.place}</p>}
        </div>
        <ul className="grid grid-cols-2 gap-x-3 gap-y-2">
          <Fact icon={BedDouble}>{bedroomLabel(p.bedrooms)}</Fact>
          <Fact icon={Bath}>{p.bathrooms ? `${p.bathrooms} bathroom${p.bathrooms === "1" ? "" : "s"}` : ""}</Fact>
          <Fact icon={p.byPublicTransport ? Bus : Footprints}>
            {p.walkMin != null ? `${p.walkMin} min ${p.byPublicTransport ? "by bus" : "walk"}` : ""}
          </Fact>
          <Fact icon={Car}>{p.carMin != null ? `${p.carMin} min by car` : ""}</Fact>
          <Fact icon={ArrowUpDown}>{p.lift ? `Lift: ${p.lift}` : "Lift: on request"}</Fact>
          <Fact icon={ParkingSquare}>{p.parking ? `Parking: ${p.parking}` : "Parking: on request"}</Fact>
        </ul>
        <p className="text-[11px] uppercase tracking-wide text-charcoal/40">To the Congress Centre</p>
        {p.note && <p className="text-sm italic text-charcoal/65">{p.note}</p>}
        <div className="mt-auto space-y-3 border-t border-charcoal/10 pt-4">
          <Price p={p} tab={tab} />
          <div className="flex flex-wrap gap-2">
            <button onClick={() => onRequest(p, "booking")} className="btn-primary rounded-none">
              <Send className="h-4 w-4" aria-hidden="true" /> Request booking
            </button>
            {tab === "request" && (
              <button onClick={() => onRequest(p, "price")} className="btn-outline rounded-none">
                <Tag className="h-4 w-4" aria-hidden="true" /> Request price
              </button>
            )}
            {p.images.length ? (
              <button onClick={() => onOpen(p)} className="btn-outline rounded-none">
                <FileText className="h-4 w-4" aria-hidden="true" /> View brochure
              </button>
            ) : (
              <button onClick={() => onRequest(p, "brochure")} className="btn-outline rounded-none">
                <FileText className="h-4 w-4" aria-hidden="true" /> Brochure
              </button>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}

function Chip({ active, onClick, children, ...rest }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`inline-flex items-center gap-1.5 whitespace-nowrap border px-3.5 py-2 text-[13px] transition ${
        active ? "border-charcoal bg-charcoal text-white" : "border-charcoal/15 bg-white text-charcoal hover:border-charcoal"
      }`}
      {...rest}
    >
      {children}
    </button>
  );
}

export default function CollectionPage() {
  const { token } = useParams();
  const [state, setState] = useState({ loading: true });
  const [tab, setTab] = useState("");
  const [size, setSize] = useState("all");
  const [sort, setSort] = useState({ id: "serial", dir: "asc" });
  const [enquiry, setEnquiry] = useState(null);
  const [viewing, setViewing] = useState(null); // property whose brochure is open

  useEffect(() => {
    let live = true;
    api(`/api/view?t=${encodeURIComponent(token)}`)
      .then((d) => {
        if (!live) return;
        setState({ data: d });
        setTab(d.collection.tabs[0]?.id || "request");
      })
      .catch((e) => live && setState({ error: e.message }));
    return () => {
      live = false;
    };
  }, [token]);

  useEffect(() => {
    if (state.data) document.title = state.data.collection.name;
  }, [state.data]);

  // Price sort is not offered on the "Price request" tab.
  useEffect(() => {
    if (tab === "request" && sort.id === "price") setSort({ id: "serial", dir: "asc" });
  }, [tab, sort.id]);

  const data = state.data;
  const sizes = useMemo(() => {
    if (!data) return [];
    return [...new Set(data.properties.map((p) => p.bedrooms))].sort((a, b) => a - b);
  }, [data]);
  const shown = useMemo(() => {
    if (!data) return [];
    const list = size === "all" ? data.properties : data.properties.filter((p) => p.bedrooms === Number(size));
    return sortProps(list, sort.id, sort.dir, tab);
  }, [data, size, sort, tab]);

  if (state.loading)
    return (
      <div className="min-h-screen bg-white">
        <div className="mx-auto max-w-6xl px-4 py-16">
          <div className="h-10 w-72 animate-pulse bg-mist" />
          <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map((i) => <div key={i} className="aspect-[3/4] animate-pulse bg-mist" />)}
          </div>
        </div>
      </div>
    );

  if (state.error)
    return (
      <div className="flex min-h-screen items-center justify-center bg-white px-6">
        <div className="max-w-sm text-center">
          <Lock className="mx-auto h-10 w-10" aria-hidden="true" />
          <p className="mt-4 font-serif text-2xl font-semibold">{state.error}</p>
          <p className="mt-2 text-sm text-charcoal/60">If you think this is a mistake, please ask the person who sent it for a new link.</p>
        </div>
      </div>
    );

  const { collection, recipient, properties } = data;
  const tabs = collection.tabs;
  const clickSort = (id) => setSort((s) => (s.id === id ? { id, dir: s.dir === "asc" ? "desc" : "asc" } : { id, dir: "asc" }));
  const noteLines = [...lines(collection.notes), ...(tab !== "request" ? lines(collection.priceNotes) : []), ...(tab === "range" ? lines(collection.rangeNotes) : [])];

  return (
    <div className="min-h-screen bg-white">
      <header className="border-b border-charcoal/10">
        <div className="mx-auto max-w-6xl px-4 pb-8 pt-10 sm:pt-14">
          <p className="text-[11px] font-medium uppercase tracking-luxe text-charcoal/55">Private &amp; confidential</p>
          <h1 className="mt-3 font-serif text-4xl font-semibold leading-none sm:text-5xl">{collection.name}</h1>
          {collection.intro && <p className="mt-4 max-w-2xl text-[15px] text-charcoal/70">{collection.intro}</p>}
          {collection.stay && <p className="mt-2 text-sm font-medium">{collection.stay}</p>}
          <div className="mt-6 flex items-start gap-3 border border-charcoal/15 bg-cloud p-4 text-[13px] leading-relaxed text-charcoal/80">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p>
              Prepared for <b className="font-medium">{recipient}</b>. These are private homes that are not publicly listed, and this
              information is confidential. <b className="font-medium">Please do not forward this link</b>: it opens only on the device that
              first opened it, and any other device is refused.
            </p>
          </div>
        </div>
        {tabs.length > 1 && (
          <nav className="mx-auto flex max-w-6xl gap-0 overflow-x-auto px-4" role="tablist" aria-label="Page version">
            {tabs.map((t) => (
              <button
                key={t.id}
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => setTab(t.id)}
                className={`-mb-px whitespace-nowrap border-b-2 px-5 py-3 font-serif text-lg font-semibold transition ${
                  tab === t.id ? "border-charcoal text-charcoal" : "border-transparent text-charcoal/45 hover:text-charcoal"
                }`}
              >
                {t.label}
              </button>
            ))}
          </nav>
        )}
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8 sm:py-10">
        <div className="space-y-5">
          <div>
            <p className="mb-2 font-serif text-lg font-semibold">1. Choose size</p>
            <div className="flex flex-wrap gap-2">
              <Chip active={size === "all"} onClick={() => setSize("all")}>All ({properties.length})</Chip>
              {sizes.map((n) => (
                <Chip key={n} active={size === String(n)} onClick={() => setSize(String(n))}>
                  {bedroomLabel(n)} ({properties.filter((p) => p.bedrooms === n).length})
                </Chip>
              ))}
            </div>
          </div>
          <div>
            <p className="mb-2 font-serif text-lg font-semibold">2. Sort by</p>
            <div className="flex flex-wrap gap-2">
              {SORTS.filter((s) => !s.priced || tab !== "request").map((s) => {
                const active = sort.id === s.id;
                const Arrow = active && sort.dir === "desc" ? ArrowDown : ArrowUp;
                return (
                  <Chip key={s.id} active={active} onClick={() => clickSort(s.id)} aria-label={`Sort by ${s.label}${active ? (sort.dir === "asc" ? ", ascending" : ", descending") : ""}`}>
                    {s.label}
                    <Arrow className={`h-3.5 w-3.5 ${active ? "" : "opacity-30"}`} aria-hidden="true" />
                  </Chip>
                );
              })}
            </div>
          </div>
        </div>

        <p className="mb-5 mt-8 text-sm text-charcoal/55">
          {shown.length} {shown.length === 1 ? "property" : "properties"}
        </p>
        {shown.length === 0 ? (
          <p className="border border-charcoal/10 p-10 text-center text-sm text-charcoal/55">No properties match this selection.</p>
        ) : (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {shown.map((p) => (
              <PropertyCard key={p.id} p={p} tab={tab} onOpen={setViewing} onRequest={(prop, kind) => setEnquiry({ prop, kind })} />
            ))}
          </div>
        )}

        {noteLines.length > 0 && (
          <ul className="mt-10 space-y-1.5 border-t border-charcoal/10 pt-6 text-[13px] text-charcoal/65">
            {noteLines.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        )}
      </main>
      <footer className="border-t border-charcoal/10 py-8 text-center text-[11px] text-charcoal/45">
        Enquiries only. Nothing is booked or charged from this page. Confidential: do not forward.
      </footer>
      {viewing && (
        <BrochureViewer p={viewing} tab={tab} paused={!!enquiry} onClose={() => setViewing(null)} onRequest={(prop, kind) => setEnquiry({ prop, kind })} />
      )}
      {enquiry && (
        <EnquiryModal
          token={token}
          property={enquiry.prop}
          kind={enquiry.kind}
          tab={tab}
          defaults={{ checkIn: collection.checkIn, checkOut: collection.checkOut }}
          onClose={() => setEnquiry(null)}
        />
      )}
    </div>
  );
}
