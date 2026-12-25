import { useState } from "react";

/** The row focus or the details last touched, which stays drawn so focus can return to it. */
export function useTouched(openKey: string) {
  const [touched, setTouched] = useState(openKey);
  const [seen, setSeen] = useState(openKey);
  if (openKey !== seen) {
    setSeen(openKey);
    if (openKey) setTouched(openKey);
  }
  return [touched, setTouched] as const;
}
