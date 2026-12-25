import Logs from "../../features/logs";
import Usage from "../../features/usage";
import { useHashParams } from "../useHashRoute.ts";

export default function ActivityPage() {
  const [{ view }] = useHashParams();
  return view === "logs" ? <Logs /> : <Usage />;
}
