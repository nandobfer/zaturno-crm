"use client"

import { useRouter, useSearchParams } from "next/navigation"
import { AnimatePresence, motion } from "framer-motion"
import { ArrowLeft, FileText, Phone } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import { apiErrorMessage } from "@/lib/api"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { useDocumentTitle } from "@/features/layout/hooks/useDocumentTitle"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { useWhatsAppNumbers } from "../../../hooks/useWhatsAppSettings"
import { useWhatsAppTemplate, useWhatsAppTemplatesRealtime } from "../../../hooks/useWhatsAppTemplates"
import { LOCK_REASON_TEXT } from "../../../utils/template-format"
import { TemplateStatusBadge } from "../templates/TemplateStatusBadge"
import { templatesTabHref, type TemplatesReturnTo } from "../templates/TemplatesTab"
import { TemplateEditorForm } from "./TemplateEditorForm"

/**
 * Página do formulário de template (`/[slug]/configuracoes/whatsapp/templates/novo` ou
 * `/{templateId}`), do número em `?numero=` (ZC-37; sem ele, o único ativo). Sem permissão de gerenciar, ou template criado
 * fora do CRM / em status não editável, abre em modo leitura. O template vem da lista (não há
 * leitura de um só).
 */
export function TemplateFormPage({ templateId }: { templateId?: string }) {
    const slug = useCompanySlug()
    const router = useRouter()
    const { can } = usePermissions()
    const searchParams = useSearchParams()
    const requestedNumber = searchParams?.get("numero") ?? null
    const returnTo: TemplatesReturnTo = searchParams?.get("voltar") === "numeros" ? "numeros" : "templates"
    const numberQuery = useWhatsAppNumbers()
    const active = (numberQuery.data ?? []).filter((item) => item.ativo)
    const number = (requestedNumber ? active.find((item) => item.id === requestedNumber) : active.length === 1 ? active[0] : undefined) ?? null
    const templateQuery = useWhatsAppTemplate(templateId ?? null, number?.id ?? null)
    useWhatsAppTemplatesRealtime()
    const back = () => router.push(templatesTabHref(slug, number?.id ?? requestedNumber, returnTo))

    const canView = can("settings.whatsapp.view")
    const canManage = can("settings.whatsapp.templates")
    const template = templateQuery.template
    const loading = numberQuery.isLoading || (Boolean(templateId) && templateQuery.isLoading)
    const lockReason = !canManage ? "Seu perfil pode apenas visualizar templates." : template?.lockReason ? LOCK_REASON_TEXT[template.lockReason] : null
    const readOnly = templateId ? !template?.canEdit || !canManage : !canManage
    const title = !templateId ? "Novo template" : readOnly ? "Template" : "Editar template"
    useDocumentTitle(template?.name)

    const content = () => {
        if (!canView || (!templateId && !canManage)) return <EmptyState icon={FileText} title="Sem acesso" description="Seu perfil não pode criar ou ver templates do WhatsApp." actionLabel="Voltar" onAction={back} />
        if (loading) return <Skeleton className="h-[560px] w-full" aria-busy="true" />
        if (numberQuery.isError) return <ErrorState title="Não foi possível carregar o número" description={apiErrorMessage(numberQuery.error, "Tente novamente.")} onRetry={() => void numberQuery.refetch()} />
        if (!number) {
            return <EmptyState icon={Phone} title="Número não encontrado" description="Escolha um número ativo em Configurações › WhatsApp e tente de novo." actionLabel="Voltar" onAction={back} />
        }
        if (templateId && templateQuery.isError) {
            return <ErrorState title="Não foi possível carregar o template" description={apiErrorMessage(templateQuery.error, "Tente novamente.")} onRetry={() => void templateQuery.refetch()} />
        }
        if (templateId && !template) return <EmptyState icon={FileText} title="Template não encontrado" description="Ele pode ter sido excluído." actionLabel="Voltar" onAction={back} />
        return (
            <TemplateEditorForm
                key={template?.templateId ?? "novo"}
                businessName={number.verifiedName ?? number.titulo}
                numberId={number.id}
                template={template}
                readOnly={readOnly}
                readOnlyReason={lockReason}
                onDone={back}
            />
        )
    }

    return (
        <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-3 rounded-md border bg-card p-3">
                <Button type="button" size="icon" variant="ghost" onClick={back} aria-label="Voltar para Configurações">
                    <ArrowLeft className="h-4 w-4" aria-hidden />
                </Button>
                <div className="min-w-0 flex-1">
                    <h1 className="flex flex-wrap items-center gap-2 text-base font-semibold leading-tight md:text-lg">
                        {title}
                        {template && <span className="font-mono text-sm font-medium text-muted-foreground">{template.name}</span>}
                        {template && <TemplateStatusBadge status={template.status} />}
                    </h1>
                    <p className="mt-0.5 truncate text-xs text-muted-foreground">
                        {number ? `Número: ${number.titulo}` : "Configurações › WhatsApp › Templates"}
                        {template?.status === "REJECTED" && template.rejectedReason ? ` · Motivo da rejeição: ${template.rejectedReason}` : ""}
                    </p>
                </div>
            </div>
            <AnimatePresence mode="wait" initial={false}>
                <motion.div key={loading ? "loading" : "ready"} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
                    {content()}
                </motion.div>
            </AnimatePresence>
        </div>
    )
}
