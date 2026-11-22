export const companyPlanKeys = {
    all: ["company-plan"] as const,
    overview: (slug: string) => [...companyPlanKeys.all, "overview", slug] as const,
    catalog: (slug: string) => [...companyPlanKeys.all, "catalog", slug] as const,
    admin: (companyId: string) => [...companyPlanKeys.all, "admin", companyId] as const,
}
