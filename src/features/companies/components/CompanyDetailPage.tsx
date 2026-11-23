"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { ExternalLink } from "lucide-react"
import { Tabs } from "@/components/zaturno/tabs"
import { Card } from "@/components/zaturno/card"
import { Skeleton } from "@/components/zaturno/skeleton"
import { ErrorState } from "@/components/feedback/ErrorState"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { adminCompanyTarget, useCompany, useSaveCompany } from "../hooks/useCompanies"
import { CompanyTabPanel as TabPanel, companyTabItems, useCompanyTab, type CompanyTab } from "./CompanySectionTabs"
import { CompanyForm } from "./CompanyForm"
import { CompanyThemeForm } from "./theme/CompanyThemeForm"
import { BranchesPanel } from "./BranchesPanel"
import { RegionsPanel } from "./RegionsPanel"
import { useDocumentTitle } from "@/features/layout/hooks/useDocumentTitle"
import { PageHeader } from "@/features/layout/components/PageHeader"
import { CompanyPlanCard } from "@/features/company-plan/components/CompanyPlanCard"

const TAB_ITEMS = companyTabItems()

/**
 * Cadastro/edição de uma empresa (`id = null` → nova). Abas Dados gerais, Tema (#189), Regionais e Filiais,
 * cada aba no caminho (`/administracao/empresas/{id}/<aba>`, ZC-27); empresa nova só tem Dados gerais até ser salva.
 * As abas ficam montadas: trocar de aba não perde o que foi digitado.
 */
export function CompanyDetailPage({ id }: { id: string | null }) {
    const [aba, setTab] = useCompanyTab(id ? `/administracao/empresas/${id}` : null)
    const active: CompanyTab = id ? (aba ?? "dados") : "dados"
    const router = useRouter()
    const { can } = usePermissions()
    const company = useCompany(id)
    const save = useSaveCompany(id)
    const readOnly = !can("companies.edit")
    useDocumentTitle(id ? company.data?.nome : null)

    const panelsOf = () => (
        <>
                <TabPanel standalone={!id} tab="dados" active={active}>
                    <Card>
                        {id && company.isLoading ? (
                            <div className="space-y-3">
                                <Skeleton shape="rect" height="2.5rem" />
                                <Skeleton shape="rect" width="66%" height="2.5rem" />
                                <Skeleton shape="rect" height="10rem" />
                            </div>
                        ) : id && company.isError ? (
                            <ErrorState onRetry={() => void company.refetch()} />
                        ) : (
                            <CompanyForm
                                key={company.data?.id ?? "nova"}
                                company={company.data ?? null}
                                readOnly={readOnly}
                                saving={save.isPending}
                                onSubmit={async (input) => {
                                    const saved = await save.mutateAsync(input).catch(() => null)
                                    if (saved && !id) router.replace(`/administracao/empresas/${saved.id}`)
                                    return Boolean(saved)
                                }}
                            />
                        )}
                    </Card>
                    {/* Plano da empresa (ZC-12): troca manual pela administração da plataforma, com folha própria. */}
                    {id && company.data && <CompanyPlanCard companyId={id} canEdit={can("companies.plan")} />}
                </TabPanel>

                {id && company.data && (
                    <TabPanel standalone={!id} tab="tema" active={active}>
                        <Card>
                            <CompanyThemeForm
                                key={company.data.id}
                                company={company.data}
                                target={adminCompanyTarget(id)}
                                readOnly={readOnly}
                                saving={save.isPending}
                                onSubmit={(input) => save.mutateAsync(input).then(() => true, () => false)}
                            />
                        </Card>
                    </TabPanel>
                )}

                {id && (
                    <>
                        <TabPanel standalone={!id} tab="regionais" active={active}>
                            <Card>
                                <RegionsPanel target={adminCompanyTarget(id)} canEdit={can("branches.edit")} />
                            </Card>
                        </TabPanel>
                        <TabPanel standalone={!id} tab="filiais" active={active}>
                            <Card>
                                <BranchesPanel target={adminCompanyTarget(id)} canEdit={can("branches.edit")} canImport={can("branches.import")} />
                            </Card>
                        </TabPanel>
                    </>
                )}
        </>
    )

    return (
        <div className="flex flex-col gap-6">
            <PageHeader
                title={id ? (company.data?.nome ?? "Empresa") : "Nova empresa"}
                trail={{ label: "Empresas", href: "/administracao/empresas" }}
                actions={
                    company.data && (
                        <Link href={`/${company.data.slug}`} className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline">
                            Abrir CRM
                            <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                        </Link>
                    )
                }
            />


            {/* Empresa nova só tem Dados gerais, sem abas; com abas, os painéis ficam montados (trocar de aba não perde o que foi digitado). */}
            {id && !aba ? (
                <Skeleton shape="rect" height="12rem" />
            ) : id ? (
                <Tabs label="Seções da empresa" items={TAB_ITEMS} value={active} onValueChange={(value) => setTab(value as CompanyTab)} className="gap-6">
                    {panelsOf()}
                </Tabs>
            ) : (
                panelsOf()
            )}
        </div>
    )
}
