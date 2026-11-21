export const plansKeys = {
    all: ["plans"] as const,
    settings: () => [...plansKeys.all, "settings"] as const,
}
