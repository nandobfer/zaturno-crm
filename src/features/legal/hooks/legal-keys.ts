export const legalKeys = {
    all: ["legal"] as const,
    overview: () => [...legalKeys.all, "overview"] as const,
    version: (versao: number) => [...legalKeys.all, "version", versao] as const,
    mine: () => [...legalKeys.all, "mine"] as const,
}
