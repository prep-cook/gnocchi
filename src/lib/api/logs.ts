import { request } from "./client.ts";
import type { components } from "./openapi.gen.ts";
import { routes } from "./routes.ts";

export type LogPage = components["schemas"]["LogLines"];

/** The application log tail; pass the previous page's marker to read only newer lines. */
export const readLogs = (options: { limit: number; marker?: string }, signal?: AbortSignal) =>
  request<LogPage>(routes.readLogs, { query: options, signal });

export const clearLogs = () => request<components["schemas"]["ClearedLogs"]>(routes.clearLogs);

export type ErrorLogFile = components["schemas"]["ErrorLogFile"];

export const listErrorLogs = (signal?: AbortSignal) =>
  request<components["schemas"]["ErrorLogFiles"]>(routes.listErrorLogs, { signal });

export const downloadErrorLog = (name: string, signal?: AbortSignal) =>
  request<Blob>(routes.downloadErrorLog, { params: { name }, signal, as: "blob" });

export const readRequestLog = (id: string, signal?: AbortSignal) =>
  request<string>(routes.readRequestLog, { params: { id }, signal, as: "text" });
