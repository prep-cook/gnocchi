// The one place the gnocchi logo is drawn. It takes its colour from the theme, so it follows light
// and dark.
import type { SVGProps } from "react";
import { VStack } from "@astryxdesign/core/Layout";
import { t } from "../lib/i18n.ts";
import { logoColor } from "../themes/site/charts.ts";
import { layout } from "../themes/site/layout.ts";
import { markPath, smallMarkPath, wordBox, wordPath, wordRingPath } from "./brandPaths.ts";

/** The mark at icon size, for the side nav's heading. */
export const BrandIcon = (props: SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 64 64" {...props}>
    <path fill={logoColor} fillRule="evenodd" d={smallMarkPath} />
  </svg>
);

/** The mark above the name, for the sign-in page. */
export function BrandLogo() {
  return (
    <VStack gap={3} hAlign="center" role="img" aria-label={t("app.brand.name")}>
      <svg viewBox="0 0 64 64" height={layout.logo.mark}>
        <path fill={logoColor} fillRule="evenodd" d={markPath} />
      </svg>
      <svg viewBox={wordBox} height={layout.logo.name}>
        <path fill="currentColor" d={wordPath} />
        <path fill={logoColor} d={wordRingPath} />
      </svg>
    </VStack>
  );
}
