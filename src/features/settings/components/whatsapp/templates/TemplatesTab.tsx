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
import { DEFAULT_TEMPLATE_FILTERS, TEMPLATE_FILTER_SCHEMA } from "./TemplateFilters"
import { TemplateList } from "./TemplateList"

/** Caminho do formulário (novo ou edição) de um template do número da empresa. */
export function templateFormHref(slug: string, templateId?: string): string {
    return `/${slug}/configuracoes/whatsapp/templates/${templateId ? encodeURIComponent(templateId) : "novo"}`
}

/** Volta do formulário: Configurações › WhatsApp › Templates. */
export const templatesTabHref = (slug: string) => `/${slug}/configuracoes?secao=whatsapp&aba=templates`

/** Templates do número da empresa em Configurações: `TemplateList` em modo gerenciar (criar, editar, excluir e sincronizar). */
export function TemplatesTab() {
    const slug = useCompanySlug()
    const router = useRouter()
    const { can } = usePermissions()
    const canManage = can("settings.whatsapp.templates")
    const list = useWhatsAppTemplates()
    const sync = useSyncWhatsAppTemplates()
    const remove = useDeleteWhatsAppTemplate()
    useWhatsAppTemplatesRealtime()
    const [filters, setFilters, resetFilters] = useUrlFilters(DEFAULT_TEMPLATE_FILTERS, TEMPLATE_FILTER_SCHEMA)
    const [deleting, setDeleting] = useState<WhatsAppTemplateDto | null>(null)
    const create = () => router.push(templateFormHref(slug))
    const open = (template: WhatsAppTemplateDto) => router.push(templateFormHref(slug, template.templateId))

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
