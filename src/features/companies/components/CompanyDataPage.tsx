"use client"

import { useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { Card } from "@/components/zaturno/card"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import { Skeleton } from "@/components/zaturno/skeleton"
import { ErrorState } from "@/components/feedback/ErrorState"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { PageHeader } from "@/features/layout/components/PageHeader"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { useCompanySlug } from "../hooks/useCompanySlug"
import { useOwnCompany, useSaveOwnCompany } from "../hooks/useCompanies"
import type { CompanyDataInput } from "../schemas"
import { CompanyForm } from "./CompanyForm"

/**
 * Cadastros › Empresa (ZC-17): a própria empresa edita nome e identificador com o MESMO formulário da Administração
 * (`variant="own"`). A empresa vem sempre do slug da rota. Sem `company.data.edit`, só leitura. Trocar o
 * identificador muda o endereço do CRM: pede confirmação e leva para o endereço novo.
 */
export function CompanyDataPage() {
    const slug = useCompanySlug()
    const router = useRouter()
    const { can } = usePermissions()
    const company = useOwnCompany(slug)
    const save = useSaveOwnCompany(slug)
    const [pendingSlug, setPendingSlug] = useState<CompanyDataInput | null>(null)
    const confirmRef = useRef<((saved: boolean) => void) | null>(null)

    const persist = async (input: CompanyDataInput): Promise<boolean> => {
        const saved = await save.mutateAsync({ nome: input.nome, slug: input.slug }).catch(() => null)
        if (saved && saved.slug !== slug) router.replace(`/${saved.slug}/empresa`)
        return Boolean(saved)
    }

    const submit = (input: CompanyDataInput): Promise<boolean> => {
        if (!company.data || input.slug === company.data.slug) return persist(input)
        setPendingSlug(input)
        return new Promise((resolve) => (confirmRef.current = resolve))
    }

    const closeConfirm = (saved: boolean) => {
        confirmRef.current?.(saved)
        confirmRef.current = null
        setPendingSlug(null)
    }

    return (
        <div className="flex flex-col gap-6">
            <PageHeader title={PAGE_TITLES.companyData} description="Nome e endereço do CRM desta empresa" />
            <Card>
                {company.isLoading ? (
                    <div className="space-y-3" aria-busy="true">
                        <Skeleton shape="rect" height="2.5rem" />
                        <Skeleton shape="rect" width="66%" height="2.5rem" />
                    </div>
                ) : company.isError || !company.data ? (
                    <ErrorState onRetry={() => void company.refetch()} />
                ) : (
                    <CompanyForm
                        key={company.data.id}
                        variant="own"
                        company={company.data}
                        readOnly={!can("company.data.edit")}
                        saving={save.isPending}
                        onSubmit={submit}
                    />
                )}
            </Card>
            <ConfirmDialog
                open={pendingSlug !== null}
                onOpenChange={(open) => !open && closeConfirm(false)}
                title="Trocar o endereço do CRM?"
                appearance="primary"
                description={
                    <>
                        O CRM passa a abrir em <span className="font-semibold text-default">/{pendingSlug?.slug}</span>. Links e favoritos com /
                        {company.data?.slug} deixarão de funcionar.
                    </>
                }
                confirmLabel="Trocar endereço"
                onConfirm={async () => {
                    if (!pendingSlug) return
                    const saved = await persist(pendingSlug)
                    confirmRef.current?.(saved)
                    confirmRef.current = null
                    setPendingSlug(null)
                }}
            />
        </div>
    )
}
