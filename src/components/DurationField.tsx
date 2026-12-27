// The field of every duration: a number and its unit, over the text the server reads.
import type { ComponentProps } from "react";
import { durationUnits, readDuration, writeDuration, type DurationUnit } from "../lib/duration.ts";
import { t } from "../lib/i18n.ts";
import { UnitField } from "./UnitField.tsx";

const unitNames: Record<DurationUnit, () => string> = {
  hours: () => t("app.duration.hours"),
  minutes: () => t("app.duration.minutes"),
  seconds: () => t("app.duration.seconds"),
};

export const DurationField = (
  props: Omit<ComponentProps<typeof UnitField<string, DurationUnit>>, "units" | "read" | "write">,
) => (
  <UnitField
    {...props}
    units={durationUnits.map((unit) => ({ value: unit, label: unitNames[unit]() }))}
    read={readDuration}
    write={writeDuration}
  />
);
