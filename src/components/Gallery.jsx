import { useState } from "react";
import { ChevronLeft, ChevronRight, X, ImageOff } from "lucide-react";

export default function Gallery({ images, title }) {
  const [i, setI] = useState(0);
  const [full, setFull] = useState(false);
  const n = images.length;
  if (!n)
    return (
      <div className="flex aspect-[4/3] items-center justify-center bg-mist text-charcoal/30">
        <ImageOff className="h-8 w-8" />
      </div>
    );
  const go = (d) => (e) => {
    e.stopPropagation();
    setI((v) => (v + d + n) % n);
  };
  const Arrows = ({ big }) =>
    n > 1 && (
      <>
        <button onClick={go(-1)} aria-label="Previous photo" className={`absolute left-3 top-1/2 -translate-y-1/2 flex items-center justify-center rounded-full bg-white/90 text-charcoal shadow-soft transition hover:bg-gold hover:text-white ${big ? "h-12 w-12" : "h-9 w-9"}`}>
          <ChevronLeft className="h-5 w-5" />
        </button>
        <button onClick={go(1)} aria-label="Next photo" className={`absolute right-3 top-1/2 -translate-y-1/2 flex items-center justify-center rounded-full bg-white/90 text-charcoal shadow-soft transition hover:bg-gold hover:text-white ${big ? "h-12 w-12" : "h-9 w-9"}`}>
          <ChevronRight className="h-5 w-5" />
        </button>
      </>
    );
  return (
    <>
      <div className="relative aspect-[4/3] cursor-zoom-in overflow-hidden bg-mist" onClick={() => setFull(true)} onContextMenu={(e) => e.preventDefault()}>
        <img src={images[i].url} alt={images[i].label || title} loading="lazy" className="h-full w-full object-cover" />
        <Arrows />
        <span className="absolute bottom-3 right-3 rounded-full bg-charcoal/70 px-2.5 py-1 text-[11px] font-semibold text-white">
          {i + 1} / {n}
        </span>
      </div>
      {full && (
        <div className="fixed inset-0 z-[95] flex items-center justify-center bg-charcoal/95 p-4" onClick={() => setFull(false)} onContextMenu={(e) => e.preventDefault()}>
          <button onClick={() => setFull(false)} aria-label="Close" className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white hover:bg-gold">
            <X className="h-5 w-5" />
          </button>
          <img src={images[i].url} alt={images[i].label || title} className="max-h-[85vh] max-w-full rounded-xl object-contain" />
          {images[i].label && <p className="absolute bottom-6 left-0 right-0 text-center text-sm text-white/80">{images[i].label}</p>}
          <Arrows big />
        </div>
      )}
    </>
  );
}
