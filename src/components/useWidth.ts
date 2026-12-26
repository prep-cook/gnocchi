// The width of an element, which says whether the tables in it have room for every column: the
// window's says too little beside a side nav and an open details panel.
import { useCallback, useState } from "react";

/** The ref to put on the element, and its width; 0 until it is measured. */
export function useWidth() {
  const [width, setWidth] = useState(0);
  const ref = useCallback((node: HTMLElement | null) => {
    if (!node) return;
    setWidth(node.getBoundingClientRect().width);
    const observer = new ResizeObserver(([entry]) => entry && setWidth(entry.contentRect.width));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}
