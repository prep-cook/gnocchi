// The version this server runs, whether there is a newer one, its address and the project's home.
import { Braces, CodeXml } from "lucide-react";
import { Button } from "@astryxdesign/core/Button";
import type { SettingsGroup } from "../../app/settings/SettingsRows.tsx";
import { useSession } from "../../app/Session.tsx";
import { icons } from "../../components/icons.ts";
import { ApiError, base } from "../../lib/api/client.ts";
import { t } from "../../lib/i18n.ts";
import { repository } from "../../lib/repository.ts";
import { errorText } from "../../lib/serverErrors.ts";
import { useLatestVersion } from "./queries.ts";
import { isAlpha, releaseStatus } from "./version.ts";

type Latest = ReturnType<typeof useLatestVersion>;

/** What the last check found; "" before one. */
function outcomeOf({ error, data }: Latest, version: string) {
  if (error instanceof ApiError && error.code === "update_check_disabled")
    return t("system.updates.disabled", { setting: "CK_NO_UPDATE_CHECK=1" });
  // The server answers 502 invalid_response when the repository has no release to redirect to.
  if (error instanceof ApiError && error.code === "invalid_response")
    return t("system.updates.noRelease");
  if (error) return t("system.updates.failed", { error: errorText(error) });
  if (data === undefined) return "";
  const status = releaseStatus(data, version);
  if (status === "current") return t("system.updates.upToDate");
  if (status === "available") return t("system.updates.available", { version: data });
  return t("system.updates.cannotCompare", { version: data || t("system.facts.notReported") });
}

export function useAbout(): SettingsGroup[] {
  const { version } = useSession();
  const latest = useLatestVersion();
  const isNewer = !!latest.data && releaseStatus(latest.data, version) === "available";
  const showsReleases = isNewer || isAlpha(version);
  const outcome = latest.isFetching ? "" : outcomeOf(latest, version);
  return [
    {
      title: t("system.card.version"),
      entries: [
        {
          id: "version",
          title: t("app.brand.name"),
          hint: [version || t("system.facts.notReported"), outcome].filter(Boolean).join(" · "),
          isLive: true,
          icon: icons.info,
          control: showsReleases ? (
            <Button
              label={t("system.updates.releases")}
              href={`${repository.url}/releases`}
              target="_blank"
              rel="noreferrer"
            />
          ) : (
            <Button
              label={t("system.updates.check")}
              isLoading={latest.isFetching}
              onClick={() => void latest.refetch()}
            />
          ),
        },
        {
          id: "address",
          title: t("system.facts.address"),
          hint: base,
          icon: Braces,
          control: null,
        },
        {
          id: "source",
          title: t("system.links.source"),
          hint: `${repository.name} · AGPL-3.0-or-later`,
          icon: CodeXml,
          control: (
            <Button
              label={t("system.links.open")}
              href={repository.url}
              target="_blank"
              rel="noreferrer"
            />
          ),
        },
      ],
    },
  ];
}
