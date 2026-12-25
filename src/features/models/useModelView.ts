import { useHashParams } from "../../app/useHashRoute.ts";
import { isChannel } from "./modelConfig.ts";

/** The page's place in the hash: tab, search, provider, open model and the add form. */
export function useModelView() {
  const [params, setParams] = useHashParams();
  return {
    tab: params.tab === "rules" ? ("rules" as const) : ("models" as const),
    query: params.q ?? "",
    provider: isChannel(params.provider) ? params.provider : undefined,
    openKey: params.model,
    isAdding: params.open === "alias",
    setTab: (tab: string) =>
      setParams({ tab: tab === "rules" ? tab : undefined, model: undefined }, "push"),
    setQuery: (q: string) => setParams({ q }, "replace"),
    setProvider: (value: string) =>
      setParams({ provider: isChannel(value) ? value : undefined }, "push"),
    setAdding: (on: boolean) => setParams({ open: on ? "alias" : undefined }, "push"),
    setOpen: (model: string | undefined) => setParams({ model }, "push"),
    clear: () => setParams({ q: undefined, provider: undefined }, "push"),
  };
}
