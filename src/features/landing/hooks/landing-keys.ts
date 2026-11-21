export const landingKeys = {
    all: ["landing"] as const,
    overview: () => [...landingKeys.all, "overview"] as const,
    version: (versao: number) => [...landingKeys.all, "version", versao] as const,
}
