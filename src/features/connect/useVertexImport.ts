import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { rereadPrices, serverKeys } from "../../app/serverQueries.ts";
import { importVertex, type VertexImport } from "../../lib/api/oauth.ts";
import { t } from "../../lib/i18n.ts";
import { reason } from "./queries.ts";

/** The region the server uses when none is given. */
const DEFAULT_REGION = "us-central1";

/** The Vertex import: its region and file, the import itself, and what it returned. */
export function useVertexImport() {
  const queryClient = useQueryClient();
  const [region, setRegion] = useState(DEFAULT_REGION);
  const [file, setFile] = useState<File | null>(null);
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<VertexImport | null>(null);
  const submit = async () => {
    if (busy) return;
    if (!file) return setFailure(t("connect.vertex.fileMissing"));
    setFailure("");
    setBusy(true);
    try {
      const imported = await importVertex(file, region.trim());
      void rereadPrices(queryClient);
      await queryClient.invalidateQueries({ queryKey: serverKeys.credentials });
      setDone(imported);
    } catch (e) {
      setFailure(reason(e));
    } finally {
      setBusy(false);
    }
  };
  return {
    region,
    setRegion,
    file,
    setFile: (files: File | File[] | null) => {
      setFile(Array.isArray(files) ? (files[0] ?? null) : files);
      setFailure("");
    },
    /** Why the file was not imported; "" when nothing failed. */
    failure,
    busy,
    done,
    submit: () => void submit(),
    reset: () => {
      setRegion(DEFAULT_REGION);
      setFile(null);
      setFailure("");
      setDone(null);
    },
  };
}

export type VertexState = ReturnType<typeof useVertexImport>;
