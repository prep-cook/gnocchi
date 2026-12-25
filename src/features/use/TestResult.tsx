import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Icon } from "@astryxdesign/core/Icon";
import { Spinner } from "@astryxdesign/core/Spinner";
import type { KeyTest } from "../../app/useKeyTest.ts";
import { icons } from "../../components/icons.ts";
import { t } from "../../lib/i18n.ts";
import { roles } from "../../themes/site/roles.ts";

/** Step 3: what asking this server for its models with the key answered. */
export function TestResult({ result }: { result: KeyTest }) {
  const level = roles.heading.card;
  switch (result.status) {
    case "idle":
    case "testing":
      return (
        <EmptyState
          title={t("use.test.testing")}
          headingLevel={level}
          icon={<Spinner size="lg" />}
        />
      );
    case "ready":
      return (
        <EmptyState
          title={t("use.test.ready")}
          description={t("use.test.readyDescription", { count: result.models.length })}
          headingLevel={level}
          icon={<Icon icon={icons.ready} size="lg" color="success" />}
        />
      );
    case "noModels":
      return (
        <EmptyState
          title={t("use.test.noModels")}
          description={t("use.test.noModelsDescription")}
          headingLevel={level}
          icon={<Icon icon={icons.attention} size="lg" color="warning" />}
        />
      );
    case "failed":
      return (
        <EmptyState
          title={t("use.test.failed")}
          description={result.message}
          headingLevel={level}
          icon={<Icon icon={icons.attention} size="lg" color="error" />}
        />
      );
  }
}
