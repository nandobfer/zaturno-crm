import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { getAuthEntry } from "@/lib/auth/server"
import { isTermsAcceptancePending } from "@/lib/auth/terms"
import { isCompanySetupPending } from "@/lib/auth/company-setup"
import { TermsAcceptanceScreen } from "@/features/legal/components/TermsAcceptanceScreen"
import { CompanySetupScreen } from "@/features/companies/components/onboarding/CompanySetupScreen"
import { AccessNotGranted } from "@/features/auth/components/AccessNotGranted"
import { SubscribeCompanyPicker } from "@/features/billing/components/SubscribeCompanyPicker"
import { SubscribeInvalidPlan } from "@/features/billing/components/SubscribeInvalidPlan"
import { listSubscribableCompanies } from "@/features/billing/services/subscribe-companies"
import { pricedCycles, subscribePath } from "@/features/billing/utils/subscribe-footer"
import { MY_PLAN_CATALOG_PATH } from "@/features/company-plan/constants"
import { GlobalShell } from "@/features/layout/components/GlobalShell"
import { getPublicPlans } from "@/features/plans/services/plans-service"
import { senderRoleName } from "@/features/conversations/utils/sender-profile"

export const metadata: Metadata = { title: "Assinar plano", robots: { index: false, follow: false } }
export const dynamic = "force-dynamic"

type Search = Promise<{ plano?: string | string[]; ciclo?: string | string[] }>

const one = (value: string | string[] | undefined) => (typeof value === "string" ? value : null)

/**
 * `/assinar?plano={id}&ciclo={mensal|anual}` (ZC-23, §6): continuação do botão de assinar da landing depois de entrar ou
 * se cadastrar. Passa pelo aceite dos termos e pela criação da empresa (primeiro login com o Google) sem perder o destino,
 * escolhe a empresa (só as em que a pessoa pode assinar ficam habilitadas) e segue para a página de planos dela, onde o
 * fluxo abre sozinho.
 */
export default async function SubscribePage({ searchParams }: { searchParams: Search }) {
    const params = await searchParams
    const planoId = one(params.plano)
    const cicloRaw = one(params.ciclo)
    const ciclo = cicloRaw === "anual" ? "anual" : cicloRaw === "mensal" ? "mensal" : null
    const self = planoId && ciclo ? subscribePath(planoId, ciclo) : "/assinar"

    const entry = await getAuthEntry()
    if (entry.status === "signed-out") redirect(`/sign-in?callbackUrl=${encodeURIComponent(self)}`)
    if (entry.status === "no-profile") return <AccessNotGranted />
    if (await isTermsAcceptancePending(entry.ctx)) return <TermsAcceptanceScreen />
    if (isCompanySetupPending(entry.ctx)) return <CompanySetupScreen nextPath={self} />
    const auth = entry.ctx

    const plans = await getPublicPlans()
    const plan = planoId ? plans.find((item) => item.id === planoId) : undefined
    const valid = Boolean(plan && ciclo && pricedCycles(plan).includes(ciclo))
    const companies = valid ? await listSubscribableCompanies(auth) : []
    const allowed = companies.filter((item) => item.podeAssinar)
    if (valid && allowed.length === 1) redirect(`/${allowed[0]!.company.slug}${MY_PLAN_CATALOG_PATH}?assinar=${encodeURIComponent(planoId!)}&ciclo=${ciclo}`)

    return (
        <GlobalShell area="hub" companies={companies.map((item) => item.company)}>
            {!valid || !plan || !ciclo ? (
                <SubscribeInvalidPlan />
            ) : (
                <SubscribeCompanyPicker plan={plan} ciclo={ciclo} companies={companies} cargo={senderRoleName(auth.roles)} />
            )}
        </GlobalShell>
    )
}
