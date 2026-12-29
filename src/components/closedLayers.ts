// Password managers count every popover in the page, shown or not, and turn their own menu off after
// a few. The library keeps the list of a closed selector, menu or date field in the page as one, and
// its components have no option to leave it out. So a closed one gives the attribute up here until
// the library shows it; the control in front of it is not touched.

/** Not a dialog, which counts with and without the attribute. */
const CLOSED = "[popover]:not(dialog, :popover-open)";

function giveUp(layer: HTMLElement) {
  const kind = layer.popover;
  layer.popover = null;
  // The browser hides a closed popover only by that attribute.
  layer.hidden = true;
  // The library rounds the last part of a field group, and passes over popovers and what has this
  // mark of its own.
  layer.dataset.astryxTooltipDescription = "";
  layer.showPopover = (...options) => {
    // The browser's own method is under this one.
    delete (layer as Partial<HTMLElement>).showPopover;
    delete layer.dataset.astryxTooltipDescription;
    layer.hidden = false;
    layer.popover = kind;
    layer.showPopover(...options);
  };
}

/** Keeps closed popovers from counting as such, from now on and in the whole page. */
export function hideClosedLayers() {
  new MutationObserver((changes) => {
    for (const { addedNodes } of changes)
      for (const node of addedNodes) {
        if (!(node instanceof HTMLElement)) continue;
        if (node.matches(CLOSED)) giveUp(node);
        node.querySelectorAll<HTMLElement>(CLOSED).forEach(giveUp);
      }
  }).observe(document.documentElement, { childList: true, subtree: true });
  // This event does not bubble, so it is caught on its way down.
  const onToggle = async ({ target }: Event) => {
    if (!(target instanceof HTMLElement) || !target.matches(CLOSED)) return;
    // Not before it has left the screen: its exit, if it has one, runs by now.
    await Promise.allSettled(target.getAnimations().map((exit) => exit.finished));
    // It may be open again.
    if (target.matches(CLOSED)) giveUp(target);
  };
  document.addEventListener("toggle", (event) => void onToggle(event), true);
}
