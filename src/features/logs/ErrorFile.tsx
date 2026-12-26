// What an error log's row opens: when the server wrote it and its size, the download, its text.
import { Button } from "@astryxdesign/core/Button";
import { Icon } from "@astryxdesign/core/Icon";
import { Text } from "@astryxdesign/core/Text";
import { Details } from "../../components/Details.tsx";
import { icons } from "../../components/icons.ts";
import { saveBlob } from "../../lib/download.ts";
import { t } from "../../lib/i18n.ts";
import { SHOWN_BYTES } from "./lines.ts";
import { LogText } from "./LogText.tsx";
import { useErrorFile, useErrorLogs } from "./queries.ts";
import { fileDate, fileSize } from "./words.tsx";

export function ErrorFileDetails({ name, onClose }: { name: string; onClose: () => void }) {
  const read = useErrorFile(name);
  const listed = useErrorLogs(true).data?.find((f) => f.name === name);
  const { data } = read;
  return (
    <Details
      title={name}
      state={
        listed && (
          <Text type="supporting" color="secondary" hasTabularNumbers>
            {fileDate(listed)} · {fileSize(listed)}
          </Text>
        )
      }
      note={data?.isCut ? t("logs.errors.cut", { size: SHOWN_BYTES / 1000 }) : undefined}
      actions={
        <Button
          label={t("logs.request.download")}
          icon={<Icon icon={icons.download} size="sm" />}
          isDisabled={!data}
          onClick={() => data && saveBlob(data.file, name)}
        />
      }
      record={
        <LogText
          title={t("logs.errors.title")}
          what={t("logs.errors.file")}
          read={read}
          text={data?.text}
        />
      }
      onClose={onClose}
    />
  );
}
