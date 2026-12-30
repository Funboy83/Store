'use client';

import { useEffect, useRef, useState } from 'react';

/** Shows a printable page at its real width, shrunk (or enlarged up to maxScale) to fit. */
export function PaperPreview({ html, width, height: minHeight, maxScale = 1 }: { html: string; width: number; height: number; maxScale?: number }) {
  const box = useRef<HTMLDivElement>(null);
  const [available, setAvailable] = useState(0);
  const [height, setHeight] = useState(minHeight);

  useEffect(() => {
    if (!box.current) return;
    const observer = new ResizeObserver(([entry]) => setAvailable(entry.contentRect.width));
    observer.observe(box.current);
    return () => observer.disconnect();
  }, []);

  const scale = Math.min(maxScale, available / width);

  return (
    <div ref={box} className="w-full">
      <div className="mx-auto overflow-hidden rounded-sm bg-white shadow-md ring-1 ring-black/10" style={{ width: width * scale, height: height * scale }}>
        {/* Scripts stay off; same-origin only lets us read how tall the page is */}
        <iframe
          title="Print preview"
          sandbox="allow-same-origin"
          srcDoc={html}
          tabIndex={-1}
          onLoad={e => setHeight(Math.max(minHeight, e.currentTarget.contentDocument?.body.offsetHeight ?? 0))}
          style={{ width, height, border: 0, transform: `scale(${scale})`, transformOrigin: '0 0' }}
        />
      </div>
    </div>
  );
}
