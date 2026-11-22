export const companyPlanKeys = {
    all: ["company-plan"] as const,
    overview: (slug: string) => [...companyPlanKeys.all, "overview", slug] as const,
    catalog: (slug: string) => [...companyPlanKeys.all, "catalog", slug] as const,
    admin: (companyId: string) => [...companyPlanKeys.all, "admin", companyId] as const,
    /** Indicador de filiais em Cadastros › Empresa (ZC-17): invalidado junto com o Meu plano. */
    branchUsage: (slug: string) => [...companyPlanKeys.all, "branch-usage", slug] as const,
}
