/** Fills the {holes} of a string: "{found} of {total}" with { found: 3, total: 48 }. A missing value is left empty. */
export const fmt = (text: string, values: Record<string, string | number>): string => text.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ""));
