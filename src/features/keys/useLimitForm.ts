// What the add and the edit dialog hold of a key's limits, and what is wrong in the form.
import { useState } from "react";
import type { ClientKeySpec } from "../../lib/api/clientKeys.ts";
import { draftOf, rebaseLimits, type Field, type LimitDraft } from "./limits.ts";
import type { Problem } from "./refusal.ts";

/** The draft builds on `spec`; when that is another one, what was changed in the form stays. */
export function useLimitForm(spec?: ClientKeySpec) {
  const [base, setBase] = useState(spec);
  const [draft, setDraft] = useState(() => draftOf(spec));
  const [problem, setProblem] = useState<Problem | null>(null);
  if (spec !== base) {
    setBase(spec);
    setDraft(rebaseLimits(base, spec, draft));
  }
  // A number field reports its value and its error in one event, so each builds on the latest
  // draft. A change of any field takes the last complaint away.
  const edit = (next: (was: LimitDraft) => LimitDraft) => {
    setDraft(next);
    setProblem(null);
  };
  const onChange = (changes: Partial<LimitDraft>) => edit((was) => ({ ...was, ...changes }));
  const onUnread = (field: Field, isUnread: boolean) =>
    edit((was) => {
      const others = was.unread.filter((each) => each !== field);
      return { ...was, unread: isUnread ? [...others, field] : others };
    });
  return { draft, problem, setProblem, onChange, onUnread };
}
