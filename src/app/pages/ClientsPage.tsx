import ClientKeys from "../../features/keys";
import { SetUpTool } from "../../features/use";
import { useHashParams } from "../useHashRoute.ts";

/** The client keys; "Set up a tool" opens over them (`?open=use`), from a key's row or a link. */
export default function ClientsPage() {
  const [params, setParams] = useHashParams();
  const close = () => setParams({ open: undefined, tool: undefined, key: undefined }, "push");
  return (
    <>
      <ClientKeys />
      {params.open === "use" && <SetUpTool onClose={close} />}
    </>
  );
}
