"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useUrlFilters } from "@/features/cadastros/hooks/useUrlFilters"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { useDeleteWhatsAppTemplate, useSyncWhatsAppTemplates, useWhatsAppTemplates, useWhatsAppTemplatesRealtime } from "../../../hooks/useWhatsAppTemplates"
import type { WhatsAppTemplateDto } from "../../../types"
import { DeleteTemplateDialog } from "./DeleteTemplateDialog"
import { DEFAULT_TEMPLATE_FILTERS, TEMPLATE_FILTER_SCHEMA, type TemplateListFilters } from "./TemplateFilters"
import { TemplateList } from "./TemplateList"

/** Sub-aba para onde o formulário volta: "templates" (padrão) ou "numeros" (aberto do "Ver detalhes" de um número). */
export type TemplatesReturnTo = "templates" | "numeros"

/** Caminho do formulário (novo ou edição) de um template de um número da empresa. */
export function templateFormHref(slug: string, templateId?: string, numberId?: string | null, returnTo: TemplatesReturnTo = "templates"): string {
    const query = new URLSearchParams()
    if (numberId) query.set("numero", numberId)
    if (returnTo !== "templates") query.set("voltar", returnTo)
    const search = query.toString()
    return `/${slug}/configuracoes/whatsapp/templates/${templateId ? encodeURIComponent(templateId) : "novo"}${search ? `?${search}` : ""}`
}

/** Volta do formulário: Configurações › WhatsApp › Templates (com o número escolhido) ou › Números da empresa. */
export const templatesTabHref = (slug: string, numberId?: string | null, returnTo: TemplatesReturnTo = "templates") =>
    returnTo === "numeros" ? `/${slug}/configuracoes/whatsapp/numeros` : `/${slug}/configuracoes/whatsapp/templates${numberId ? `?numero=${encodeURIComponent(numberId)}` : ""}`

/** Filtros na URL (sub-aba Templates) ou só no estado (modal "Ver detalhes" de um número). */
function useTemplateFilters(local: boolean): [TemplateListFilters, (values: TemplateListFilters) => void, () => void] {
    const [urlFilters, setUrlFilters, resetUrlFilters] = useUrlFilters(DEFAULT_TEMPLATE_FILTERS, TEMPLATE_FILTER_SCHEMA)
    const [state, setState] = useState<TemplateListFilters>(DEFAULT_TEMPLATE_FILTERS)
    return local ? [state, setState, () => setState(DEFAULT_TEMPLATE_FILTERS)] : [urlFilters, setUrlFilters, resetUrlFilters]
}

interface TemplatesTabProps {
    /** Número cujos templates são listados (ZC-37); `null` = o único ativo. */
    numberId: string | null
    /** Filtros só no estado do componente (modal), sem mexer na URL. */
    localFilters?: boolean
    returnTo?: TemplatesReturnTo
}

/** Templates de um número da empresa em Configurações: `TemplateList` em modo gerenciar (criar, editar, excluir e sincronizar). */
export function TemplatesTab({ numberId, localFilters = false, returnTo = "templates" }: TemplatesTabProps) {
    const slug = useCompanySlug()
    const router = useRouter()
    const { can } = usePermissions()
    const canManage = can("settings.whatsapp.templates")
    const list = useWhatsAppTemplates(numberId)
    const sync = useSyncWhatsAppTemplates(numberId)
    const remove = useDeleteWhatsAppTemplate(numberId)
    useWhatsAppTemplatesRealtime()
    const [filters, setFilters, resetFilters] = useTemplateFilters(localFilters)
    const [deleting, setDeleting] = useState<WhatsAppTemplateDto | null>(null)
    const create = () => router.push(templateFormHref(slug, undefined, numberId, returnTo))
    const open = (template: WhatsAppTemplateDto) => router.push(templateFormHref(slug, template.templateId, numberId, returnTo))

    return (
        <>
            <TemplateList
                data={list.data}
                isLoading={list.isLoading}
                isError={list.isError}
                error={list.error}
                onRetry={() => void list.refetch()}
                onSync={canManage ? () => sync.mutate() : undefined}
                syncing={sync.isPending}
                filters={filters}
                onFiltersChange={setFilters}
                onClearFilters={resetFilters}
                mode={{ kind: "manage", canManage, onOpen: open, onDelete: setDeleting }}
                actions={
                    canManage && (
                        <Button size="sm" onClick={create}>
                            <Plus className="h-3.5 w-3.5" aria-hidden /> Novo template
                        </Button>
                    )
                }
                empty={{
                    description: "Crie um template e envie para a aprovação da Meta.",
                    ...(canManage ? { actionLabel: "Novo template", onAction: create } : {}),
                }}
            />
            <DeleteTemplateDialog
                template={deleting}
                onCancel={() => setDeleting(null)}
                onConfirm={(template) => {
                    setDeleting(null)
                    remove.mutate(template)
                }}
            />
        </>
    )
}
