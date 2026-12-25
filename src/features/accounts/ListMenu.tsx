// The page's menu: check every quota, what the page adds, and the upload of credential files.
import { useRef, useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { FileInput } from "@astryxdesign/core/FileInput";
import { VStack } from "@astryxdesign/core/Layout";
import { MoreMenu } from "@astryxdesign/core/MoreMenu";
import type { IconProps } from "@astryxdesign/core/Icon";
import { Spinner } from "@astryxdesign/core/Spinner";
import type { useQuota } from "../../app/QuotaProvider.tsx";
import { useAvailable } from "../../app/useAvailable.ts";
import { icons } from "../../components/icons.ts";
import type { Row } from "../../lib/accountRows.ts";
import { routes } from "../../lib/api/routes.ts";
import { t } from "../../lib/i18n.ts";
import type { Writes } from "./writes.tsx";

const styles = stylex.create({ hidden: { display: "none" } });

/** The button turns while an upload or the quota check runs. */
export function ListMenu({
  rows,
  quota,
  writes,
  extra,
}: {
  rows: Row[];
  quota: ReturnType<typeof useQuota>;
  writes: Writes;
  /** What the page adds after the quota check. */
  extra: { label: string; icon: IconProps["icon"]; onClick: () => void }[];
}) {
  const isAvailable = useAvailable();
  const input = useRef<HTMLInputElement>(null);
  const [isChecking, setChecking] = useState(false);
  const isUploading = writes.isBusy("upload");
  const upload = t("accounts.actions.upload");
  const check = t("accounts.actions.checkQuotas");
  const running = isUploading ? upload : isChecking ? check : "";
  const checkAll = async () => {
    setChecking(true);
    await quota.checkAll(rows.map((r) => r.account));
    setChecking(false);
  };
  return (
    <>
      {/* Beside the menu, not in it: closing the menu must not take the open file dialog's field. */}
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
      <MoreMenu
        label={t("app.list.moreActions")}
        alignment="end"
        icon={running ? <Spinner size="sm" aria-label={running} /> : undefined}
        items={[
          {
            label: check,
            icon: icons.quota,
            isDisabled: isChecking || !rows.some((r) => quota.canCheck(r.account)),
            onClick: () => void checkAll(),
          },
          ...extra,
          {
            label: upload,
            icon: icons.upload,
            isDisabled: isUploading || !isAvailable(routes.uploadCredentials),
            onClick: () => input.current?.click(),
          },
        ]}
      />
    </>
  );
}
