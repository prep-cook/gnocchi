import { QuotaProvider } from "./QuotaProvider.tsx";
import { useEarlyReads } from "./serverQueries.ts";
import { Shell } from "./Shell.tsx";

/** The app after sign-in, its own chunk (chunks.ts). */
export default function SignedIn() {
  useEarlyReads();
  return (
    <QuotaProvider>
      <Shell />
    </QuotaProvider>
  );
}
