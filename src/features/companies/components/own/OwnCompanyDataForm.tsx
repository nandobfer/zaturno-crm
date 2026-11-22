"use client"

import { useRef, useState } from "react"
import { usePathname, useRouter } from "next/navigation"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import type { CompanyDataInput } from "../../schemas"
import type { CompanyDto } from "../../types"
import { useSaveOwnCompany } from "../../hooks/useCompanies"
import { CompanyForm } from "../CompanyForm"

interface OwnCompanyDataFormProps {
    slug: string
    company: CompanyDto
    readOnly: boolean
}

/**
 * Aba Dados gerais de Cadastros › Empresa (ZC-17): o MESMO formulário da Administração (`variant="own"`, só nome e
 * identificador). Trocar o identificador muda o endereço do CRM: pede confirmação e leva para o endereço novo,
 * mantendo a aba.
 */
export function OwnCompanyDataForm({ slug, company, readOnly }: OwnCompanyDataFormProps) {
    const router = useRouter()
    const pathname = usePathname()
    const save = useSaveOwnCompany(slug)
    const [pendingSlug, setPendingSlug] = useState<CompanyDataInput | null>(null)
    const confirmRef = useRef<((saved: boolean) => void) | null>(null)

    const persist = async (input: CompanyDataInput): Promise<boolean> => {
        const saved = await save.mutateAsync({ nome: input.nome, slug: input.slug }).catch(() => null)
        if (saved && saved.slug !== slug) {
            // A aba fica na URL (`?aba=`, escrita por `history.replaceState`): o endereço novo a preserva.
            const rest = (pathname ?? "").split("/").slice(2).join("/") || "empresa"
            router.replace(`/${saved.slug}/${rest}${window.location.search}`)
        }
        return Boolean(saved)
    }

    const submit = (input: CompanyDataInput): Promise<boolean> => {
        if (input.slug === company.slug) return persist(input)
        setPendingSlug(input)
        return new Promise((resolve) => (confirmRef.current = resolve))
    }

    const finish = (saved: boolean) => {
        confirmRef.current?.(saved)
        confirmRef.current = null
        setPendingSlug(null)
    }

    return (
        <>
            <CompanyForm key={company.id} variant="own" company={company} readOnly={readOnly} saving={save.isPending} onSubmit={submit} />
            <ConfirmDialog
                open={pendingSlug !== null}
                onOpenChange={(open) => !open && finish(false)}
                title="Trocar o endereço do CRM?"
                appearance="primary"
                description={
                    <>
                        O CRM passa a abrir em <span className="font-semibold text-default">/{pendingSlug?.slug}</span>. Links e favoritos com /
                        {company.slug} deixarão de funcionar.
                    </>
                }
                confirmLabel="Trocar endereço"
                onConfirm={async () => {
                    if (!pendingSlug) return
                    finish(await persist(pendingSlug))
                }}
            />
        </>
    )
}
