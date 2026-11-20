/** Etapas e rótulos do funil (sem Mongoose; usados por modelo, API e telas). */

export const LEAD_STAGES = ["prospeccao", "lead", "venda_quente", "convertido", "perdido", "opt_out"] as const
export type LeadStage = (typeof LEAD_STAGES)[number]

/** Colunas ativas do kanban, nesta ordem (FR-018). */
export const ACTIVE_STAGES = ["prospeccao", "lead", "venda_quente", "convertido"] as const satisfies readonly LeadStage[]
export type ActiveStage = (typeof ACTIVE_STAGES)[number]

/** Desfechos fora das colunas (FR-020). */
export const OUTCOME_STAGES = ["perdido", "opt_out"] as const satisfies readonly LeadStage[]

export const STAGE_LABEL: Record<LeadStage, string> = {
    prospeccao: "Prospecção",
    lead: "Lead",
    venda_quente: "Venda quente",
    convertido: "Convertido",
    perdido: "Perdido",
    opt_out: "Opt-out",
}

/** Explicação da regra de entrada e saída de cada coluna (FR-018). */
export const STAGE_RULE: Record<LeadStage, string> = {
    prospeccao: "Entra por mensagem de número desconhecido, criação manual ou importação. Vai para Lead quando o cliente responde, ao vincular e converter o contato ou arrastando (sem resposta do cliente, com justificativa).",
    lead: "O cliente respondeu. Vai para Venda quente ao criar a primeira cotação ou arrastando, quando o vendedor reconhece interesse concreto (sem cotação, com justificativa).",
    venda_quente: "Tem cotação ou interesse concreto (necessidade, quantidade ou pedido de preço). Os cards podem ser arrastados entre as etapas em qualquer direção; voltar etapa exige justificativa e cancela as cotações abertas, após confirmação.",
    convertido: "Venda fechada, marcada manualmente. Exige cotação aberta (sem ela, o formulário de cotação abre ao soltar o card): o vendedor escolhe a cotação aceita e as demais são canceladas. Sair daqui é reabertura, com justificativa.",
    perdido: "Encerrado com motivo. Pode ser reaberto como Lead, com justificativa.",
    opt_out: "O cliente pediu para não receber mensagens. Não volta ao funil por arraste.",
}

export const LEAD_EVENT_TYPES = ["criacao", "etapa", "responsavel", "interesse", "cotacao", "reabertura", "vinculo", "mescla"] as const
export type LeadEventType = (typeof LEAD_EVENT_TYPES)[number]

export const LEAD_EVENT_PATHS = ["arrastar", "card", "lote", "rodizio", "automatico", "importacao", "inbound", "manual", "vinculo", "campanha", "atendimento"] as const
export type LeadEventPath = (typeof LEAD_EVENT_PATHS)[number]

/** Etapas em que um lead pode nascer (botão "+" e importação). */
export const CREATABLE_STAGES = ["prospeccao", "lead", "venda_quente"] as const satisfies readonly LeadStage[]
export type CreatableStage = (typeof CREATABLE_STAGES)[number]

/** Etapas em andamento: no máximo um lead nelas por cliente (ou por contato sem cliente). */
export const OPEN_STAGES = ["prospeccao", "lead", "venda_quente"] as const satisfies readonly LeadStage[]

/** Tamanho máximo da justificativa de movimento manual fora da automação. */
export const MOVE_JUSTIFICATION_MAX = 500

export const QUOTE_STATUSES = ["aberta", "aceita", "cancelada"] as const
export type QuoteStatus = (typeof QUOTE_STATUSES)[number]

export const LOST_REASONS = [
    "Preço acima do esperado",
    "Comprou de concorrente",
    "Sem necessidade no momento",
    "Sem retorno do cliente",
    "Outro",
] as const

/** Evento de tempo real das ações em lote (um por canal, só com a contagem). */
export const LEADS_BULK_EVENT = "leads-bulk-updated"

/** Frase do rodapé da cotação (MSG-054), no PDF e na prévia em tela. */
export const QUOTE_FOOTER = "Cotação para negociação. Valores sujeitos à confirmação na proposta."
