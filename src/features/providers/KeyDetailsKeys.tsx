// The keys of the open group, one line each: the masked key, its requests, whether it fails and,
// where it waits, what of it does and until when.
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@astryxdesign/core/Button";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Text } from "@astryxdesign/core/Text";
import { serverKeys } from "../../app/serverQueries.ts";
import { icons } from "../../components/icons.ts";
import { RowAction } from "../../components/RowActions.tsx";
import { StateText } from "../../components/Titled.tsx";
import { readResource } from "../../lib/api/config.ts";
import type { components } from "../../lib/api/openapi.gen.ts";
import { sum } from "../../lib/credentials.ts";
import { t } from "../../lib/i18n.ts";
import { isFailing, type Entry, type KeyWait } from "../../lib/providerGroups.ts";
import { roughSpan } from "../../lib/time.ts";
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

/** When the whole key is back, or else each of its models that cool. */
function Waiting({ wait: { until, models }, now }: { wait: KeyWait; now: number }) {
  const back = (at: number) =>
    at > now
      ? t("accounts.state.backIn", { time: roughSpan(at - now) })
      : t("accounts.state.cooling");
  if (until !== undefined) return <StateText state="waiting">{back(until)}</StateText>;
  return models.map((m) => (
    <StateText key={m.model} state="waiting">
      {`${m.model} · ${back(m.until)}`}
    </StateText>
  ));
}

type LineProps = {
  mask?: string;
  place: number;
  traffic: Traffic;
  wait?: KeyWait;
  now: number;
  /** The reset of this key alone. */
  onReset: () => void;
  isBusy: boolean;
  isResetting: boolean;
};

/** `mask`: the masked key; without one the line goes by `place`, in words. */
function KeyLine({ mask, place, traffic, wait, now, onReset, isBusy, isResetting }: LineProps) {
  const name = mask ?? t("providers.panel.keyNumber", { n: place });
  return (
    <HStack gap={3} vAlign="center" wrap="wrap">
      <Text type={mask ? "code" : "body"}>{name}</Text>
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
      {wait && (
        <>
          <Waiting wait={wait} now={now} />
          <RowAction
            label={t("accounts.actions.resetCooldown")}
            name={name}
            icon={icons.resetCooldown}
            isDisabled={isBusy}
            isLoading={isResetting}
            onClick={onReset}
          />
        </>
      )}
    </HStack>
  );
}

export function KeyDetailsKeys({
  entry,
  now,
  isBusy,
  isResetting,
  reset,
}: {
  entry: Entry;
  now: number;
  isBusy: boolean;
  isResetting: boolean;
  reset: (waits: KeyWait[]) => void;
}) {
  const masked = useMaskedKeys(entry.group["@id"] ?? "");
  const [isAll, setAll] = useState(false);
  // The key whose own button was pressed last, which shows the reset under way.
  const [pressed, setPressed] = useState("");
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
      {drawn.map(({ key, traffic, wait }, i) => (
        <KeyLine
          key={key["@id"] ?? i}
          mask={maskOf(key["@id"])}
          place={i + 1}
          traffic={traffic}
          wait={wait}
          now={now}
          isBusy={isBusy}
          isResetting={isResetting && pressed === wait?.authIndex}
          onReset={() => {
            if (!wait) return;
            setPressed(wait.authIndex);
            reset([wait]);
          }}
        />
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
