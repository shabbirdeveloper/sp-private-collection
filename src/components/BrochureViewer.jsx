import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Send, Tag } from "lucide-react";

/** Full-screen brochure: the property's pages stacked full width, with a back bar and Request booking. */
export default function BrochureViewer({ p, tab, onClose, onRequest, paused }) {
  const [broken, setBroken] = useState(false);
  const back = useRef(null);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    back.current?.focus();
    return () => { document.body.style.overflow = prev; };
  }, []);
  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape" && !paused) onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, paused]);

  const title = [p.code, p.address || p.place].filter(Boolean).join(" · ");
  return (
    <div className="fixed inset-0 z-[80] overflow-y-auto bg-cloud" role="dialog" aria-modal="true" aria-label={`Brochure ${title}`}
      onContextMenu={(e) => e.target.tagName === "IMG" && e.preventDefault()}>
      <div className="sticky top-0 z-10 border-b border-charcoal/10 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-3">
          <button ref={back} onClick={onClose} className="btn-outline rounded-none px-3 py-2">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back
          </button>
          <p className="min-w-0 flex-1 truncate font-serif text-lg font-semibold">{title}</p>
          {tab === "request" && (
            <button onClick={() => onRequest(p, "price")} className="btn-outline hidden rounded-none sm:inline-flex">
              <Tag className="h-4 w-4" aria-hidden="true" /> Request price
            </button>
          )}
          <button onClick={() => onRequest(p, "booking")} className="btn-primary rounded-none">
            <Send className="h-4 w-4" aria-hidden="true" /> <span className="hidden sm:inline">Request booking</span><span className="sm:hidden">Request</span>
          </button>
        </div>
      </div>
      <div className="mx-auto max-w-5xl space-y-4 px-0 py-4 sm:px-4 sm:py-8">
        {broken && (
          <p className="mx-4 border border-charcoal/15 bg-white p-3 text-center text-sm text-charcoal/70">
            Some pages could not load. The page links expire after an hour: reload this page to see them again.
          </p>
        )}
        {p.images.map((img, i) => (
          <img key={img.url} src={img.url} alt={img.label || `${title}, page ${i + 1}`} loading={i < 2 ? "eager" : "lazy"} draggable={false}
            onError={() => setBroken(true)} className="block w-full bg-white shadow-soft" />
        ))}
        <div className="flex justify-center px-4 pb-8 pt-2">
          <button onClick={() => onRequest(p, "booking")} className="btn-primary rounded-none">
            <Send className="h-4 w-4" aria-hidden="true" /> Request booking
          </button>
        </div>
      </div>
    </div>
  );
}
