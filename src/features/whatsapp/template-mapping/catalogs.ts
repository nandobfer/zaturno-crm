import { Building2, CalendarCheck, Headset, MapPin, Megaphone, Store, Tag, Type, UserCog, UserRound } from "lucide-react"
import { VISIT_REMINDER_FIELDS, VISIT_REMINDER_SOURCE_LABELS, VISIT_REMINDER_SOURCE_TYPES, type VisitReminderSourceType } from "@/features/visits/utils/visit-reminder"
import { MORNING_SUMMARY_FIELDS, MORNING_SUMMARY_SOURCE_LABELS, MORNING_SUMMARY_SOURCE_TYPES, type MorningSummarySourceType } from "@/features/my-day/utils/morning-summary-catalog"
import { PER_RECIPIENT_TYPES, SOURCE_TYPE_LABEL, VARIABLE_FIELDS, VARIABLE_SOURCE_TYPES, type VariableSourceType } from "@/features/campaigns/utils/template-variables"
import type { SourceCatalog } from "./utils/variables"

/** Campanha: dados de cada destinatário (cliente, contato, responsável) + fixos (campanha, oferta, empresa). */
export const CAMPAIGN_CATALOG: SourceCatalog<VariableSourceType> = {
    order: VARIABLE_SOURCE_TYPES,
    labels: SOURCE_TYPE_LABEL,
    fields: VARIABLE_FIELDS,
    icons: { cliente: Building2, contato: UserRound, responsavel: UserCog, campanha: Megaphone, oferta: Tag, empresa: Store, texto: Type },
    perRecipient: PER_RECIPIENT_TYPES,
}

export const CONVERSATION_SOURCE_TYPES = ["cliente", "contato", "responsavel", "atendente", "empresa", "texto"] as const
export type ConversationSourceType = (typeof CONVERSATION_SOURCE_TYPES)[number]

/**
 * Nova conversa: um destinatário só, já conhecido — cada origem vira o valor real na hora (sem
 * "se o dado estiver vazio"). "Atendente" é quem está enviando.
 */
export const CONVERSATION_CATALOG: SourceCatalog<ConversationSourceType> = {
    order: CONVERSATION_SOURCE_TYPES,
    labels: { cliente: "Cliente", contato: "Contato", responsavel: "Responsável", atendente: "Atendente", empresa: "Empresa", texto: "Texto livre" },
    fields: {
        cliente: VARIABLE_FIELDS.cliente,
        contato: VARIABLE_FIELDS.contato,
        responsavel: VARIABLE_FIELDS.responsavel,
        atendente: { nome: "Nome do atendente", primeiroNome: "Primeiro nome do atendente" },
        empresa: VARIABLE_FIELDS.empresa,
    },
    icons: { cliente: Building2, contato: UserRound, responsavel: UserCog, atendente: Headset, empresa: Store, texto: Type },
    perRecipient: [],
}

/** Resumo matinal (issue #90): o destinatário é o vendedor; "Resumo do dia" traz os totais e o link do Meu dia. */
export const MORNING_SUMMARY_CATALOG: SourceCatalog<MorningSummarySourceType> = {
    order: MORNING_SUMMARY_SOURCE_TYPES,
    labels: MORNING_SUMMARY_SOURCE_LABELS,
    fields: MORNING_SUMMARY_FIELDS,
    icons: { vendedor: UserRound, resumo: CalendarCheck, empresa: Store, texto: Type },
    perRecipient: [],
}

/** Lembrete da visita esquecida (issue #51): o destinatário é o vendedor; "Visita" traz o cliente e o check-in. */
export const VISIT_REMINDER_CATALOG: SourceCatalog<VisitReminderSourceType> = {
    order: VISIT_REMINDER_SOURCE_TYPES,
    labels: VISIT_REMINDER_SOURCE_LABELS,
    fields: VISIT_REMINDER_FIELDS,
    icons: { vendedor: UserRound, visita: MapPin, empresa: Store, texto: Type },
    perRecipient: [],
}
