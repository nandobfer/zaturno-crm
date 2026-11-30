"use client"

import { useState } from "react"
import { Button } from "@/components/zaturno/button"
import { Combobox } from "@/components/zaturno/combobox"
import { Modal } from "@/components/zaturno/modal"
import { COMPANY_SEGMENT, DYNAMIC_SEGMENT, routeHref } from "@/features/guides/catalog/routes"
import { useGuideCompanies } from "@/features/guides/hooks/useGuideCompanies"

/** A tela do guia pode abrir de verdade (sem item específico, `{id}`). */
export const canOpenOnScreen = (rota: string) => !rota.includes(DYNAMIC_SEGMENT)

/** URL da tela real numa aba nova, com o nonce da prévia ou da seleção. */
export function screenUrl(rota: string, slug: string | null, param: string, nonce: string): string | null {
    const href = routeHref(rota, slug)
    return href ? `${href}?${param}=${encodeURIComponent(nonce)}` : null
}

interface OpenOnScreenDialogProps {
    open: boolean
    rota: string
    title: string
    confirmLabel: string
    onOpenChange: (open: boolean) => void
    onConfirm: (slug: string | null) => void
}

/** Escolhe a empresa para abrir a tela do guia (telas de empresa); telas globais abrem direto (ZC-24). */
export function OpenOnScreenDialog({ open, rota, title, confirmLabel, onOpenChange, onConfirm }: OpenOnScreenDialogProps) {
    const needsCompany = rota.startsWith(`/${COMPANY_SEGMENT}`)
    const companies = useGuideCompanies(open && needsCompany)
    const [slug, setSlug] = useState<string | undefined>(undefined)
    const chosen = slug ?? (companies.data?.length === 1 ? companies.data[0]!.slug : undefined)

    return (
        <Modal
            open={open}
            onOpenChange={onOpenChange}
            title={title}
            description={needsCompany ? "A tela abre numa aba nova, na empresa escolhida. A mesma tela vale para todas as empresas." : "A tela abre numa aba nova."}
            footer={
                <>
                    <Button type="button" appearance="subtle" onClick={() => onOpenChange(false)}>
                        Cancelar
                    </Button>
                    <Button type="button" appearance="primary" disabled={needsCompany && !chosen} onClick={() => onConfirm(needsCompany ? (chosen ?? null) : null)}>
                        {confirmLabel}
                    </Button>
                </>
            }
        >
            {needsCompany ? (
                <Combobox
                    label="Empresa"
                    placeholder="Escolha a empresa"
                    options={(companies.data ?? []).map((company) => ({ value: company.slug, label: company.nome, description: company.slug }))}
                    value={chosen}
                    onValueChange={setSlug}
                    isLoading={companies.isLoading}
                    emptyText="Você não acessa nenhuma empresa"
                />
            ) : (
                <p className="text-body text-subtle">{rota}</p>
            )}
        </Modal>
    )
}
