import type { TemplateButtonType } from "../schemas/whatsapp-template.schema"
import type { TemplateLockReason, TemplateStatusDto, WhatsAppTemplateDto } from "../types"

/** Rótulos pt-BR e aparência dos templates do WhatsApp. */

export const TEMPLATE_STATUS_LABEL: Record<TemplateStatusDto, string> = {
    PENDING: "Em análise",
    APPROVED: "Aprovado",
    REJECTED: "Rejeitado",
    PAUSED: "Pausado",
    DISABLED: "Desativado",
    IN_APPEAL: "Em recurso",
    PENDING_DELETION: "Excluindo",
    DELETED: "Excluído",
    ARCHIVED: "Arquivado",
    LIMIT_EXCEEDED: "Limite excedido",
    UNKNOWN: "Desconhecido",
}

/** Classes do selo de status (cores semânticas fixas: não são cores de marca). */
export const TEMPLATE_STATUS_TONE: Record<TemplateStatusDto, string> = {
    PENDING: "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200",
    APPROVED: "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950 dark:text-emerald-200",
    REJECTED: "border-red-300 bg-red-50 text-red-800 dark:border-red-700 dark:bg-red-950 dark:text-red-200",
    PAUSED: "border-orange-300 bg-orange-50 text-orange-800 dark:border-orange-700 dark:bg-orange-950 dark:text-orange-200",
    DISABLED: "border-red-300 bg-red-50 text-red-800 dark:border-red-700 dark:bg-red-950 dark:text-red-200",
    IN_APPEAL: "border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-700 dark:bg-sky-950 dark:text-sky-200",
    PENDING_DELETION: "border-muted bg-muted text-muted-foreground",
    DELETED: "border-muted bg-muted text-muted-foreground",
    ARCHIVED: "border-muted bg-muted text-muted-foreground",
    LIMIT_EXCEEDED: "border-red-300 bg-red-50 text-red-800 dark:border-red-700 dark:bg-red-950 dark:text-red-200",
    UNKNOWN: "border-muted bg-muted text-muted-foreground",
}

/** Status oferecidos no filtro da lista (os demais aparecem raramente). */
export const FILTER_STATUSES: readonly TemplateStatusDto[] = ["APPROVED", "PENDING", "REJECTED", "PAUSED", "DISABLED"]

export const TEMPLATE_CATEGORY_LABEL: Record<WhatsAppTemplateDto["category"], string> = {
    MARKETING: "Marketing",
    UTILITY: "Utilidade",
    AUTHENTICATION: "Autenticação",
}

export const TEMPLATE_CATEGORY_HINT: Record<WhatsAppTemplateDto["category"], string> = {
    MARKETING: "Promoções, ofertas, novidades e convites.",
    UTILITY: "Avisos de um pedido, cotação ou atendimento já em andamento.",
    AUTHENTICATION: "Código de verificação (senha de uso único), com texto fixo da Meta.",
}

export const QUALITY_TONE: Record<NonNullable<WhatsAppTemplateDto["qualityScore"]>, { label: string; className: string }> = {
    GREEN: { label: "Qualidade alta", className: "bg-emerald-500" },
    YELLOW: { label: "Qualidade média", className: "bg-amber-500" },
    RED: { label: "Qualidade baixa", className: "bg-red-500" },
    UNKNOWN: { label: "Qualidade ainda não avaliada", className: "bg-muted-foreground/40" },
}

export const LOCK_REASON_TEXT: Record<Exclude<TemplateLockReason, null>, string> = {
    external: "Criado fora do CRM (no Gerenciador do WhatsApp): somente leitura.",
    other_company: "Criado por outra empresa que usa este número: somente leitura.",
    status: "A Meta só permite editar templates aprovados, rejeitados ou pausados.",
}

export const BUTTON_TYPE_LABEL: Record<TemplateButtonType, string> = {
    QUICK_REPLY: "Resposta rápida",
    URL: "Acessar site",
    PHONE_NUMBER: "Ligar",
    COPY_CODE: "Copiar código",
}

/** Busca sem acento e sem diferenciar maiúsculas. */
export function matchesSearch(template: Pick<WhatsAppTemplateDto, "name" | "body">, search: string): boolean {
    const normalize = (value: string) =>
        value
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .toLowerCase()
    const term = normalize(search.trim())
    if (!term) return true
    return normalize(template.name).includes(term.replace(/\s+/g, "_")) || normalize(template.body.text).includes(term)
}
