// The page's controls beside "Add account".
import { useRef, useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { FileInput } from "@astryxdesign/core/FileInput";
import { VStack } from "@astryxdesign/core/Layout";
import type { LucideIcon } from "lucide-react";
import type { useQuota } from "../../app/QuotaProvider.tsx";
import { useAvailable } from "../../app/useAvailable.ts";
import { icons } from "../../components/icons.ts";
import type { Row } from "../../lib/accountRows.ts";
import { routes } from "../../lib/api/routes.ts";
import { t } from "../../lib/i18n.ts";
import type { Writes } from "./writes.tsx";

const styles = stylex.create({ hidden: { display: "none" } });

/**
 * The page's own controls: check every quota, upload credential files and what the page adds. The
 * upload's file field is the caller's to draw, outside the title row: a menu that closes must not
 * take the open file dialog's field.
 */
export function useListActions({
  rows,
  quota,
  writes,
  extra,
}: {
  rows: Row[];
  quota: ReturnType<typeof useQuota>;
  writes: Writes;
  /** What the page adds after the upload. */
  extra: { label: string; icon: LucideIcon; onClick: () => void }[];
}) {
  const isAvailable = useAvailable();
  const input = useRef<HTMLInputElement>(null);
  const [isChecking, setChecking] = useState(false);
  const isUploading = writes.isBusy("upload");
  const upload = t("accounts.actions.upload");
  const checkAll = async () => {
    setChecking(true);
    await quota.checkAll(rows.map((r) => r.account));
    setChecking(false);
  };
  const actions = [
    {
      label: t("accounts.actions.checkQuotas"),
      icon: icons.quota,
      isBusy: isChecking,
      isDisabled: isChecking || !rows.some((r) => quota.canCheck(r.account)),
      onClick: () => void checkAll(),
    },
    {
      label: upload,
      icon: icons.upload,
      isBusy: isUploading,
      isDisabled: isUploading || !isAvailable(routes.uploadCredentials),
      onClick: () => input.current?.click(),
    },
    ...extra,
  ];
  const field = (
    <VStack xstyle={styles.hidden}>
      <FileInput
        ref={input}
        label={upload}
        accept=".json,application/json"
        isMultiple
        value={[]}
        onChange={(files) => {
          const list = Array.isArray(files) ? files : files ? [files] : [];
          if (list.length) writes.upload(list);
        }}
      />
    </VStack>
  );
  return { actions, field };
}
