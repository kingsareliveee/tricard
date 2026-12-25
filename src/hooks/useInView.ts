import { useEffect, useRef, useState } from 'react';

/**
 * Tracks whether a DOM section is currently visible in (or near) the viewport
 * so heavy 3D WebGL scenes, live simulations, and SVG previews only run when needed.
 */
export function useInView<T extends HTMLElement = HTMLDivElement>(
  rootMargin = '160px',
  initial = false
) {
  const ref = useRef<T | null>(null);
  const [inView, setInView] = useState(initial);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }
    const io = new IntersectionObserver(
      ([entry]) => {
        setInView(entry.isIntersecting);
      },
      { rootMargin, threshold: 0.01 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [rootMargin]);

  return { ref, inView };
}
