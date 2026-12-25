// What Overview shows while the server has nothing to serve with: the three steps to a first
// request.
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Icon } from "@astryxdesign/core/Icon";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Step, Stepper } from "@astryxdesign/core/Stepper";
import { Heading } from "@astryxdesign/core/Text";
import { useConnectAccount } from "../../app/connectEntry.ts";
import { icons } from "../../components/icons.ts";
import { t } from "../../lib/i18n.ts";
import { roles } from "../../themes/site/roles.ts";

/** `hasClientKey`: the second step is done. */
export function FirstUse({ hasClientKey }: { hasClientKey: boolean }) {
  const connect = useConnectAccount();
  return (
    <Card padding={roles.card.padding}>
      <VStack gap={roles.gap.card}>
        <Heading level={roles.heading.card} accessibilityLevel={roles.heading.section}>
          {t("overview.start.heading")}
        </Heading>
        <Stepper orientation="vertical" activeStep={0} label={t("overview.start.heading")}>
          <Step
            step={0}
            label={t("overview.start.connect")}
            description={t("overview.start.connectLine")}
          >
            <HStack>
              <Button
                label={t("overview.start.connect")}
                variant={roles.primaryAction.variant}
                icon={<Icon icon={icons.add} />}
                onClick={() => connect()}
              />
            </HStack>
          </Step>
          <Step
            step={1}
            label={t("overview.start.key")}
            description={t("overview.start.keyLine")}
            status={hasClientKey ? "success" : undefined}
          >
            {!hasClientKey && (
              <HStack>
                <Button
                  label={t("overview.start.keyAction")}
                  variant="secondary"
                  icon={<Icon icon={icons.keys} />}
                  href="#clients"
                />
              </HStack>
            )}
          </Step>
          <Step
            step={2}
            label={t("overview.start.tool")}
            description={t("overview.start.toolLine")}
          >
            <HStack>
              <Button
                label={t("overview.start.tool")}
                variant="secondary"
                icon={<Icon icon={icons.terminal} />}
                href="#clients?open=use"
              />
            </HStack>
          </Step>
        </Stepper>
      </VStack>
    </Card>
  );
}
