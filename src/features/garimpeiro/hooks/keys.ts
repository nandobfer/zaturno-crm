/** Chaves do TanStack Query do Agente Garimpeiro (ZC-50). */
export const garimpeiroKeys = {
    company: (slug: string) => ["garimpeiro", slug] as const,
    settings: (slug: string) => ["garimpeiro", slug, "settings"] as const,
    reasons: (slug: string) => ["garimpeiro", slug, "reasons"] as const,
    disqualified: (slug: string) => ["garimpeiro", slug, "disqualified"] as const,
    runs: (slug: string, page: number, status: string | null) => ["garimpeiro", slug, "runs", page, status] as const,
    run: (slug: string, runId: string) => ["garimpeiro", slug, "run", runId] as const,
    disqualifyOptions: (slug: string) => ["garimpeiro", slug, "disqualify-options"] as const,
    global: ["garimpeiro-global"] as const,
    globalRuns: (page: number, empresa: string | null, status: string | null) => ["garimpeiro-global", "runs", page, empresa, status] as const,
    globalRun: (runId: string) => ["garimpeiro-global", "run", runId] as const,
    schedule: ["garimpeiro-global", "schedule"] as const,
}
