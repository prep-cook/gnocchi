import Models from "../../features/models";
import PayloadRules from "../../features/payload";
import { useHashParams } from "../useHashRoute.ts";

export default function ModelsPage() {
  const [{ view }] = useHashParams();
  return view === "payload" ? <PayloadRules /> : <Models />;
}
