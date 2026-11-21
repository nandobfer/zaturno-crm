export const platformThemeKeys = {
    all: ["platform-theme"] as const,
    settings: () => [...platformThemeKeys.all, "settings"] as const,
}
