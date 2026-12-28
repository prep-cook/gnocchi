import { request } from "./client.ts";
import type { components } from "./openapi.gen.ts";
import { routes } from "./routes.ts";

/** What a million tokens of one model cost, as one provider's accounts or one key group serve it. */
export type ModelPrice = components["schemas"]["ModelPriceRow"];
export type PriceList = components["schemas"]["PriceListStatus"];

export const modelPrices = (signal?: AbortSignal) =>
  request<components["schemas"]["ModelPrices"]>(routes.modelPrices, { signal });
