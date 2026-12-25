// A dialog of a few steps and its choice cards, from the form-wizard-dialog template: the title and
// the stepper pinned on top, one step in the body, two buttons at the foot.
import type { ReactNode } from "react";
import { Dialog, DialogHeader } from "@astryxdesign/core/Dialog";
import { Grid, type GridProps } from "@astryxdesign/core/Grid";
import { Icon, type IconProps } from "@astryxdesign/core/Icon";
import { RadioIndicator } from "@astryxdesign/core/Indicator";
import {
  HStack,
  Layout,
  LayoutContent,
  LayoutFooter,
  LayoutHeader,
  StackItem,
} from "@astryxdesign/core/Layout";
import { SelectableCard } from "@astryxdesign/core/SelectableCard";
import { SelectableCardGroup } from "@astryxdesign/core/SelectableCardGroup";
import { Step, Stepper } from "@astryxdesign/core/Stepper";
import { Text } from "@astryxdesign/core/Text";
import { layout } from "../themes/site/layout.ts";

/** One choice out of a few, as cards; two groups that share `chosen` make one choice. */
export function Choices({
  title,
  columns = 2,
  items,
  chosen,
  onChoose,
}: {
  title: string;
  columns?: GridProps["columns"];
  items: readonly { id: string; name: string; icon: IconProps["icon"] }[];
  chosen: string;
  onChoose: (id: string) => void;
}) {
  return (
    <SelectableCardGroup
      label={title}
      value={items.some(({ id }) => id === chosen) ? chosen : null}
      onChange={(id: string | null) => id && onChoose(id)}
    >
      <Grid columns={columns} gap={2} width="100%">
        {items.map(({ id, name, icon }) => (
          <SelectableCard
            key={id}
            label={name}
            value={id}
            padding={3}
            renderIndicator={(props) => <RadioIndicator {...props} />}
          >
            <HStack gap={2} vAlign="center" minHeight={layout.choiceRow}>
              <Icon icon={icon} size="sm" />
              <Text>{name}</Text>
            </HStack>
          </SelectableCard>
        ))}
      </Grid>
    </SelectableCardGroup>
  );
}

/** `label` names the stepper, `at` is the step shown, and `isFailed` marks that step as failed. */
export function Wizard({
  title,
  label,
  steps,
  at,
  isFailed = false,
  onClose,
  back,
  next,
  children,
}: {
  title: string;
  label: string;
  steps: readonly string[];
  at: number;
  isFailed?: boolean;
  onClose: () => void;
  back: ReactNode;
  next?: ReactNode;
  children: ReactNode;
}) {
  const onOpenChange = (open: boolean) => !open && onClose();
  const stepper = (
    <Stepper activeStep={at} orientation="horizontal" density="compact" label={label}>
      {steps.map((name, i) => (
        <Step
          key={name}
          step={i}
          label={name}
          status={isFailed && i === at ? "error" : undefined}
          indicator={
            i > at ? (
              <Text type="supporting" color="secondary">
                {String(i + 1)}
              </Text>
            ) : (
              "auto"
            )
          }
        />
      ))}
    </Stepper>
  );
  return (
    <Dialog isOpen onOpenChange={onOpenChange} width={layout.wizardDialog} purpose="form">
      <Layout
        height="fill"
        padding={4}
        defaultHasDividers
        header={
          <>
            <DialogHeader title={title} onOpenChange={onOpenChange} hasDivider={false} />
            <LayoutHeader hasDivider={false}>{stepper}</LayoutHeader>
          </>
        }
        content={<LayoutContent>{children}</LayoutContent>}
        footer={
          <LayoutFooter>
            <HStack gap={2}>
              <StackItem size="fill">{back}</StackItem>
              {next}
            </HStack>
          </LayoutFooter>
        }
      />
    </Dialog>
  );
}
