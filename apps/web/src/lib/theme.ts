export const themePreferences = ["system", "light", "dark"] as const;

export function themePreference(value: unknown) {
  return value === "light" || value === "dark" ? value : "system";
}
