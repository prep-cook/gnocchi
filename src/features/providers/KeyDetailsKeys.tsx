// The keys of the open group, one line each: the masked key, its requests and whether it fails.
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@astryxdesign/core/Button";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Text } from "@astryxdesign/core/Text";
import { serverKeys } from "../../app/serverQueries.ts";
import { StateText } from "../../components/Titled.tsx";
import { readResource } from "../../lib/api/config.ts";
import type { components } from "../../lib/api/openapi.gen.ts";
import { sum } from "../../lib/credentials.ts";
import { t } from "../../lib/i18n.ts";
import { isFailing, type Entry } from "../../lib/providerGroups.ts";
import { roles } from "../../themes/site/roles.ts";

const FIRST_KEYS = 10;

/** The masked keys as the server writes them; the stored config shows no key at all. */
const useMaskedKeys = (id: string) =>
  useQuery({
    // Under the config's key, so a write of the config reads them again.
    queryKey: [...serverKeys.config, "provider", id],
    queryFn: async ({ signal }) => {
      const resource = await readResource("provider", id, signal);
      return (resource as components["schemas"]["ConfigResource"]).keys ?? [];
    },
  }).data;

type Traffic = Entry["keys"][number]["traffic"];

/** `mask`: the masked key; without one the line goes by `place`, in words. */
function KeyLine({ mask, place, traffic }: { mask?: string; place: number; traffic: Traffic }) {
  return (
    <HStack gap={3} vAlign="center" wrap="wrap">
      <Text type={mask ? "code" : "body"}>
        {mask ?? t("providers.panel.keyNumber", { n: place })}
      </Text>
      <Text type={roles.textType.supporting} color="secondary" hasTabularNumbers>
        {traffic
          ? t("accounts.panel.requests", {
              total: sum(traffic.total),
              failed: sum(traffic.failed),
            })
          : t("app.quota.notReported")}
      </Text>
      {isFailing(traffic) && (
        <StateText state="attention">{t("providers.panel.keyFailing")}</StateText>
      )}
    </HStack>
  );
}

export function KeyDetailsKeys({ entry }: { entry: Entry }) {
  const masked = useMaskedKeys(entry.group["@id"] ?? "");
  const [isAll, setAll] = useState(false);
  if (!entry.keys.length) return <Text color="secondary">{t("providers.status.noKeys")}</Text>;
  // A short key is masked whole, which tells nothing apart: it goes by its place, as one not read
  // yet does.
  const maskOf = (id: string | undefined) => {
    const mask = masked?.find((m) => m.id === id)?.masked_key;
    return mask === "\u2026" ? undefined : mask;
  };
  const drawn = isAll ? entry.keys : entry.keys.slice(0, FIRST_KEYS);
  const rest = entry.keys.length - drawn.length;
  return (
    <VStack gap={1} hAlign="start">
      {drawn.map(({ key, traffic }, i) => (
        <KeyLine key={key["@id"] ?? i} mask={maskOf(key["@id"])} place={i + 1} traffic={traffic} />
      ))}
      {rest > 0 && (
        <Button
          label={t("providers.panel.otherKeys", { count: rest })}
          variant="secondary"
          size={roles.rowAction.size}
          onClick={() => setAll(true)}
        />
      )}
    </VStack>
  );
}
