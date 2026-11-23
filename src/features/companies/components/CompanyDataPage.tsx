"use client"

import type { ReactNode } from "react"

import { Card } from "@/components/zaturno/card"
import { Skeleton } from "@/components/zaturno/skeleton"
import { Tabs } from "@/components/zaturno/tabs"
import { ErrorState } from "@/components/feedback/ErrorState"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { PageHeader } from "@/features/layout/components/PageHeader"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { MY_PLAN_CATALOG_PATH } from "@/features/company-plan/constants"
import { useCompanyPlanOverview } from "@/features/company-plan/hooks/useCompanyPlan"
import { PlanSummaryCard } from "@/features/company-plan/components/PlanSummaryCard"
import { OWN_BRANCHES_READ_KEYS } from "../constants"
import { useCompanySlug } from "../hooks/useCompanySlug"
import { ownCompanyTarget, useOwnCompany, useSaveOwnCompany } from "../hooks/useCompanies"
import { BranchesPanel } from "./BranchesPanel"
import { RegionsPanel } from "./RegionsPanel"
import { CompanyThemeForm } from "./theme/CompanyThemeForm"
import { CompanyTabPanel, companyTabItems, useCompanyTab, type CompanyTab } from "./CompanySectionTabs"
import { OwnBranchUsage } from "./own/OwnBranchUsage"
import { OwnCompanyDataForm } from "./own/OwnCompanyDataForm"

/**
 * Cadastros › Empresa (ZC-17): as MESMAS abas da Administração — Dados gerais, Tema, Regionais e Filiais —, com a
 * empresa sempre a do slug, cada aba no caminho (`/{empresa}/empresa/<aba>`, ZC-27). "Empresa ativa" e a troca manual de
 * plano ficam na Administração.
 * - Dados gerais e Tema: `company.data.view` (só leitura sem `company.data.edit`).
 * - Regionais e Filiais: `company.data.view`, `company.branches.edit` ou `company.branches.import`.
 */
export function CompanyDataPage() {
    const slug = useCompanySlug()
    const { can, isLoading } = usePermissions()
    const canView = can("company.data.view")
    const canEdit = can("company.data.edit")
    const canBranches = OWN_BRANCHES_READ_KEYS.some((key) => can(key))
    const visible: CompanyTab[] = [...(canView ? (["dados", "tema"] as const) : []), ...(canBranches ? (["regionais", "filiais"] as const) : [])]
    const [active, setTab] = useCompanyTab(`/${slug}/empresa`, isLoading ? null : visible)
    const company = useOwnCompany(slug, canView)
    const plan = useCompanyPlanOverview(canView && can("company_plan.view"))
    const save = useSaveOwnCompany(slug)
    const target = ownCompanyTarget(slug)

    const companyBody = (render: (data: NonNullable<typeof company.data>) => ReactNode) =>
        company.isLoading ? (
            <div className="space-y-3" aria-busy="true">
                <Skeleton shape="rect" height="2.5rem" />
                <Skeleton shape="rect" width="66%" height="2.5rem" />
            </div>
        ) : company.isError || !company.data ? (
            <ErrorState onRetry={() => void company.refetch()} />
        ) : (
            render(company.data)
        )

    return (
        <div className="flex flex-col gap-6">
            <PageHeader title={PAGE_TITLES.companyData} description="Dados, tema, regionais e filiais do CRM desta empresa" />
            {!active && (
                <div className="space-y-3" aria-busy="true">
                    <Skeleton shape="rect" height="2.5rem" />
                    <Skeleton shape="rect" height="12rem" />
                </div>
            )}
            {active && (
            <Tabs label="Seções da empresa" listGuide="empresa.abas" items={companyTabItems(visible)} value={active} onValueChange={(value) => setTab(value as CompanyTab)} className="gap-6">
                {canView && (
                    <>
                        <CompanyTabPanel standalone={false} tab="dados" active={active}>
                            <Card>{companyBody((data) => <OwnCompanyDataForm slug={slug} company={data} readOnly={!canEdit} />)}</Card>
                            {plan.data?.plano && (
                                <PlanSummaryCard overview={plan.data} catalogHref={`/${slug}${MY_PLAN_CATALOG_PATH}`} canManage={can("company_plan.manage")} />
                            )}
                        </CompanyTabPanel>
                        <CompanyTabPanel standalone={false} tab="tema" active={active}>
                            <Card>
                                {companyBody((data) => (
                                    <CompanyThemeForm
                                        key={data.id}
                                        company={data}
                                        target={target}
                                        readOnly={!canEdit}
                                        saving={save.isPending}
                                        onSubmit={(input) => save.mutateAsync(input).then(() => true, () => false)}
                                    />
                                ))}
                            </Card>
                        </CompanyTabPanel>
                    </>
                )}
                {canBranches && (
                    <>
                        <CompanyTabPanel standalone={false} tab="regionais" active={active}>
                            <Card>
                                <RegionsPanel target={target} canEdit={can("company.branches.edit")} />
                            </Card>
                        </CompanyTabPanel>
                        <CompanyTabPanel standalone={false} tab="filiais" active={active}>
                            <Card>
                                <BranchesPanel
                                    target={target}
                                    canEdit={can("company.branches.edit")}
                                    canImport={can("company.branches.import")}
                                    header={<OwnBranchUsage slug={slug} />}
                                />
                            </Card>
                        </CompanyTabPanel>
                    </>
                )}
            </Tabs>
            )}
        </div>
    )
}
