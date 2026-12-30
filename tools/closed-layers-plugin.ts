import type { Plugin } from "vite";

// The defaults of the library's `useLayer`, and what the build has in their place.
const CHANGES = [
  ["options.lazyMount ?? false", "options.lazyMount ?? true"],
  ["options.keepsMountAfterShow ?? false", "false"],
] as const;

/**
 * Leaves the closed lists, menus, date fields and tooltips of the library out of the page. A
 * password manager counts every popover in the page, shown or not, and each change of that
 * attribute; after a few it turns its own menu off with a warning. The library has the option, but
 * most of its components do not pass it on, so the build changes the defaults. It fails when the
 * library no longer has them.
 */
export function closedLayersPlugin(): Plugin {
  let isChanged = false;
  return {
    name: "closed-layers",
    apply: "build",
    enforce: "pre",
    buildStart() {
      isChanged = false;
    },
    transform(code, id) {
      if (!/@astryxdesign\/core\/.*\/useLayer\.[jt]sx?$/.test(id)) return;
      let changed = code;
      for (const [from, to] of CHANGES) {
        if (code.split(from).length !== 2) this.error(`${id} does not have "${from}" once`);
        changed = changed.replace(from, to);
      }
      isChanged = true;
      return { code: changed, map: null };
    },
    buildEnd(error) {
      if (!error && !isChanged) this.error("the library's useLayer was not found");
    },
  };
}
