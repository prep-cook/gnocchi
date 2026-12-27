// The configuration as a file, in the Advanced settings: Export saves it without its secrets, and
// Import replaces the configuration with such a file once the operator has seen what that changes.
import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { FileInput } from "@astryxdesign/core/FileInput";
import { MetadataList, MetadataListItem } from "@astryxdesign/core/MetadataList";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/Layout";
import { useAction } from "../../app/useAction.ts";
import { FormDialog } from "../../components/FormDialog.tsx";
import { ApiError } from "../../lib/api/client.ts";
import {
  configRevision,
  exportConfig,
  exportConfigFile,
  importConfig,
} from "../../lib/api/config.ts";
import { exportName, hiddenChanges, importCounts, secretsLost } from "../../lib/backup.ts";
import { saveBlob } from "../../lib/download.ts";
import { list, t } from "../../lib/i18n.ts";
import { notify } from "../../lib/notify.ts";
import { errorText } from "../../lib/serverErrors.ts";
import { roles } from "../../themes/site/roles.ts";

export function ExportButton() {
  const action = useAction("config");
  const save = () =>
    void action.run(async () => saveBlob(await exportConfigFile(), exportName(new Date())));
  return (
    <Button
      label={t("config.backup.export")}
      variant="secondary"
      isLoading={action.busy}
      onClick={save}
    />
  );
}

/** A chosen file's text, and what importing it over `revision` would change. */
type Plan = {
  text: string;
  revision: number;
  /** The import changes what the server reads only when it starts. */
  isRestartRequired: boolean;
  counts: ReturnType<typeof importCounts> & { lostKeys: number };
  hidden: ReturnType<typeof hiddenChanges>;
};

async function planOf(file: File): Promise<Plan> {
  const text = await file.text();
  // Parsed for the preview only: the server gets the text.
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(t("config.import.notJson"));
  }
  const revision = await configRevision();
  const receipt = await importConfig(text, revision, true);
  const { resources } = await exportConfig();
  const lost = secretsLost(resources, parsed);
  if (lost.managementKey) throw new Error(t("config.import.managementKey"));
  const counts = { ...importCounts(receipt.changes), lostKeys: lost.keys };
  const hidden = hiddenChanges(resources, parsed, receipt.changes);
  return { text, revision, isRestartRequired: receipt.restart_required, counts, hidden };
}

/** The chosen file and its preview; only the latest choice may answer. */
function usePlan() {
  const [file, setFile] = useState<File | null>(null);
  const [plan, setPlan] = useState<Plan>();
  const [error, setError] = useState("");
  const [isReading, setReading] = useState(false);
  const latest = useRef(0);
  const choose = async (next: File | null) => {
    const at = ++latest.current;
    setFile(next);
    setPlan(undefined);
    setError("");
    setReading(!!next);
    if (!next) return;
    try {
      const found = await planOf(next);
      if (at === latest.current) setPlan(found);
    } catch (e) {
      if (at === latest.current) setError(errorText(e));
    }
    if (at === latest.current) setReading(false);
  };
  /** A refused import: the preview no longer holds, so the file is chosen again. */
  const refuse = (message: string) => {
    void choose(null);
    setError(message);
  };
  return { file, plan, error, isReading, choose, refuse, setError };
}

function Counts({ counts }: { counts: Plan["counts"] }) {
  const rows: [label: string, n: number][] = [
    [t("config.import.added"), counts.added],
    [t("config.import.changed"), counts.changed],
    [t("config.import.removed"), counts.removed],
  ];
  if (counts.lostKeys) rows.push([t("config.import.lostKeys"), counts.lostKeys]);
  return (
    <MetadataList columns="single">
      {rows.map(([label, n]) => (
        <MetadataListItem key={label} label={label}>
          <Text hasTabularNumbers>{String(n)}</Text>
        </MetadataListItem>
      ))}
    </MetadataList>
  );
}

/** A line for each change that the counts hide. */
function HiddenChanges({ hidden: { isNewKey, hosts, addresses } }: { hidden: Plan["hidden"] }) {
  const lines: string[] = [];
  if (isNewKey) lines.push(t("config.import.newKey"));
  if (hosts) lines.push(t("config.import.newHosts", { count: hosts.length, hosts: list(hosts) }));
  if (addresses.length) {
    const moved = addresses.map(
      ({ name, address }) => `${name} → ${address || t("config.import.defaultAddress")}`,
    );
    lines.push(t("config.import.newAddresses", { addresses: list(moved) }));
  }
  return lines.map((line) => <Text key={line}>{line}</Text>);
}

function ImportDialog({ onClose }: { onClose: () => void }) {
  const { file, plan, error, isReading, choose, refuse, setError } = usePlan();
  const action = useAction("config");
  const queryClient = useQueryClient();
  const submit = async () => {
    if (!plan) return isReading ? undefined : setError(error || t("config.import.noFile"));
    let isRestartRequired = false;
    const ok = await action.run(async () => {
      try {
        const receipt = await importConfig(plan.text, plan.revision);
        isRestartRequired = receipt.restart_required;
      } catch (e) {
        if (e instanceof ApiError && e.status === 412) refuse(t("config.import.stale"));
        throw e;
      } finally {
        await queryClient.invalidateQueries();
      }
    }, t("config.import.done"));
    // A toast: this dialog covers the page's banner. Raised after the run, since an import can end
    // the session, which takes down the notices before it; this one names nothing of that session.
    if (isRestartRequired) notify("info", t("app.restart.pending"));
    if (ok) onClose();
  };
  const removes = !!plan && plan.counts.removed + plan.counts.lostKeys > 0;
  return (
    <FormDialog
      title={t("config.import.title")}
      submitLabel={t("config.backup.import")}
      busy={action.busy}
      isSubmitWaiting={isReading}
      isDestructive={removes}
      onSubmit={() => void submit()}
      onClose={onClose}
    >
      <VStack gap={roles.gap.card}>
        <Text>{t("config.import.secrets")}</Text>
        <FileInput
          label={t("config.import.file")}
          accept=".json,application/json"
          value={file}
          onChange={(next) => void choose(Array.isArray(next) ? next[0] : next)}
          status={error ? { type: "error", message: error } : undefined}
        />
        {plan && <Counts counts={plan.counts} />}
        {plan && <HiddenChanges hidden={plan.hidden} />}
        {plan?.isRestartRequired && <Banner status="warning" title={t("app.restart.pending")} />}
      </VStack>
    </FormDialog>
  );
}

export function ImportButton() {
  const [isOpen, setOpen] = useState(false);
  return (
    <>
      <Button label={t("config.backup.import")} variant="secondary" onClick={() => setOpen(true)} />
      {isOpen && <ImportDialog onClose={() => setOpen(false)} />}
    </>
  );
}
