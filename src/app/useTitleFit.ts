import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";

/**
 * What the title row gives up, in this order, to stay one line: nothing, the secondary buttons
 * (into the menu), the primary action's full label.
 */
export const fits = { buttons: 0, menu: 1, short: 2 } as const;
type Fit = (typeof fits)[keyof typeof fits];

/**
 * The first form, from `first` on, that `room` holds. `needed` has the width of each form drawn so
 * far; one not drawn yet is tried, which measures it.
 */
export function fitOf(room: number, first: Fit, needed: ReadonlyMap<Fit, number>): Fit {
  if (first <= fits.buttons && (needed.get(fits.buttons) ?? 0) <= room) return fits.buttons;
  return (needed.get(fits.menu) ?? 0) <= room ? fits.menu : fits.short;
}

type Refs = {
  row: RefObject<HTMLElement | null>;
  heading: RefObject<HTMLHeadingElement | null>;
  controls: RefObject<HTMLElement | null>;
};

/** The width of the heading's whole text, also while it is cut. */
function textWidth(heading: HTMLElement) {
  const text = document.createTreeWalker(heading, NodeFilter.SHOW_TEXT).nextNode();
  if (!text) return 0;
  const range = document.createRange();
  range.selectNodeContents(text);
  return Array.from(range.getClientRects()).reduce((sum, rect) => sum + rect.width, 0);
}

/** False until the web font is in: widths measured before that are the fallback font's. */
function useFontsReady() {
  const [isReady, setReady] = useState(false);
  useEffect(() => {
    void document.fonts?.ready.then(() => setReady(true));
  }, []);
  return isReady;
}

/**
 * The form in which the page's controls fit beside its title. A phone starts at the menu. `content`
 * names what the row holds; when it changes, every form is measured again.
 */
export function useTitleFit({ row, heading, controls }: Refs, isPhone: boolean, content: string) {
  const first = isPhone ? fits.menu : fits.buttons;
  const [chosen, setChosen] = useState<Fit>(first);
  const fit = chosen < first ? first : chosen;
  const key = `${useFontsReady()} ${content}`;
  const measured = useRef({ key, needed: new Map<Fit, number>() });
  useLayoutEffect(() => {
    if (measured.current.key !== key) measured.current = { key, needed: new Map() };
    const { needed } = measured.current;
    const measure = () => {
      if (!row.current || !heading.current || !controls.current) return;
      const gap = parseFloat(getComputedStyle(row.current).columnGap) || 0;
      const taken = gap + controls.current.getBoundingClientRect().width;
      needed.set(fit, Math.ceil(textWidth(heading.current) + taken));
      setChosen(fitOf(row.current.clientWidth, first, needed));
    };
    measure();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    for (const el of [row.current, heading.current, controls.current])
      if (el) observer?.observe(el);
    return () => observer?.disconnect();
  }, [row, heading, controls, first, fit, key]);
  return fit;
}
