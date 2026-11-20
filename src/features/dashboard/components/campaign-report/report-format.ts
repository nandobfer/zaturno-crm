import type { NotContactedReason } from "@/features/campaigns/utils/recipient-contact"

/** Formatação curta do relatório por campanha. */

export const percentOf = (part: number, total: number) => (total > 0 ? `${Math.round((part / total) * 100)}%` : "—")

export const shortDay = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`

export const STAGE_BG: Record<string, string> = {
    prospeccao: "bg-stage-prospeccao",
    lead: "bg-stage-lead",
    venda_quente: "bg-stage-venda-quente",
    convertido: "bg-stage-convertido",
    perdido: "bg-stage-perdido",
    opt_out: "bg-stage-opt-out",
}

/** Cores dos motivos de não contato (significado fixo: erro é vermelho, fila é cinza). */
export const REASON_COLOR: Record<NotContactedReason, string> = {
    fila: "#a1a1aa",
    sem_whatsapp: "#dc2626",
    limite_meta: "#f97316",
    opt_out_marketing: "#7c3aed",
    nao_entregue: "#f59e0b",
    aguardando_entrega: "#0ea5e9",
    outros: "#cbd5e1",
}

/** O que fazer com cada motivo (aparece no tooltip). */
export const REASON_ACTION: Partial<Record<NotContactedReason, string>> = {
    fila: "ainda na fila de envio",
    sem_whatsapp: "atualize o celular no cadastro do cliente",
    limite_meta: "aguarde a Meta liberar o número",
    opt_out_marketing: "o cliente bloqueou marketing no WhatsApp",
    nao_entregue: "confira o número com o cliente",
}
