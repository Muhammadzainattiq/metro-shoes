"use client";

import Image from "next/image";
import { useState } from "react";

export function Gallery({ images, name }: { images: { url: string; alt: string }[]; name: string }) {
  const [active, setActive] = useState(0);
  const [zoom, setZoom] = useState<{ x: number; y: number } | null>(null);
  const img = images[active];
  if (!img) return <div className="aspect-[4/5] bg-porcelain" />;
  return (
    <div className="flex flex-col-reverse gap-4 md:flex-row">
      {images.length > 1 && (
        <div className="no-scrollbar flex gap-3 overflow-x-auto md:flex-col">
          {images.map((im, i) => (
            <button key={im.url} type="button" onClick={() => setActive(i)} aria-label={`Show image ${i + 1} of ${name}`} aria-current={i === active} className={`relative aspect-[4/5] w-20 shrink-0 cursor-pointer border transition ${i === active ? "border-espresso" : "border-transparent opacity-70 hover:opacity-100"}`}>
              <Image src={im.url} alt="" fill sizes="80px" className="object-cover" />
            </button>
          ))}
        </div>
      )}
      <div
        className="relative aspect-[4/5] flex-1 cursor-zoom-in overflow-hidden bg-porcelain"
        onMouseMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setZoom({ x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 });
        }}
        onMouseLeave={() => setZoom(null)}
      >
        <Image
          key={img.url}
          src={img.url}
          alt={img.alt}
          fill
          priority
          sizes="(min-width:1024px) 50vw, 100vw"
          className="animate-fade-in object-cover transition-transform duration-300 ease-out"
          style={zoom ? { transform: "scale(1.8)", transformOrigin: `${zoom.x}% ${zoom.y}%` } : undefined}
        />
      </div>
    </div>
  );
}
