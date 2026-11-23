/** Chaves do TanStack Query dos guias (ZC-24). */
export const guidesKeys = {
    all: ["guides"] as const,
    admin: () => [...guidesKeys.all, "admin"] as const,
    list: (situacao: string) => [...guidesKeys.admin(), "list", situacao] as const,
    detail: (id: string) => [...guidesKeys.admin(), "detail", id] as const,
    version: (id: string, versao: number) => [...guidesKeys.admin(), "version", id, versao] as const,
    routes: () => [...guidesKeys.admin(), "routes"] as const,
    targets: (rota: string) => [...guidesKeys.admin(), "targets", rota] as const,
    current: (caminho: string) => [...guidesKeys.all, "current", caminho] as const,
    runtime: (id: string) => [...guidesKeys.all, "runtime", id] as const,
    window: () => [...guidesKeys.all, "window"] as const,
}
