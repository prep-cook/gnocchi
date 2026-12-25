/** Settings › Advanced with the JSON editor of one config key open. */
export const editorHref = (key: string) =>
  `#settings?${new URLSearchParams({ section: "advanced", key }).toString()}`;

/** Settings › Logging, which holds the file log and usage switches. */
export const loggingHref = "#settings?section=logging";
