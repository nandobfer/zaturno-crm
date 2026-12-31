import type { DeliveryStatus } from "../../constants"

/** Vocabulário comum aos conectores de anúncios da Meta (ZC-99 e ZC-100). Módulo PURO: tela e servidor. */

/** Versão própria da API publicitária: não segue a da integração de atendimento. */
export const META_ADS_API_VERSION = "v27.0"
/** Limite de cada chamada à API publicitária. */
export const META_HTTP_TIMEOUT_MS = 20_000
/** Prazo documentado entre o fato e o envio. */
export const META_WINDOW_DAYS = 7

export const CONNECTION_MODES = ["simulacao", "transmissao", "pausado"] as const
export type ConnectionMode = (typeof CONNECTION_MODES)[number]
export const CONNECTION_MODE_LABELS: Record<ConnectionMode, string> = { simulacao: "Simulação local", transmissao: "Transmitindo", pausado: "Pausado" }

/** `nao_comprovado`: a Meta não permitiu confirmar; o vínculo fica pendente de revisão. */
export const CHECK_RESULTS = ["ok", "divergente", "nao_comprovado"] as const
export type CheckResult = (typeof CHECK_RESULTS)[number]
export const CHECK_RESULT_LABELS: Record<CheckResult, string> = { ok: "Confirmado", divergente: "Não corresponde", nao_comprovado: "Não foi possível confirmar" }

export const ATTENTION_CODES = ["credencial_invalida", "permissao_negada", "associacao_invalida"] as const
export type AttentionCode = (typeof ATTENTION_CODES)[number]
export const ATTENTION_LABELS: Record<AttentionCode, string> = {
    credencial_invalida: "A Meta recusou a credencial publicitária. Reconecte com um token válido.",
    permissao_negada: "A credencial não tem permissão para enviar eventos. Revise as permissões e reconecte.",
    associacao_invalida: "A Meta não confirmou a ligação entre os ativos. Revise os dados do vínculo e verifique de novo.",
}

/** Motivo técnico, sem o texto devolvido pela Meta. */
export const SEND_REASONS = ["recusado", "limite", "rede", "sem_confirmacao", "interrompido", "credencial_invalida", "permissao_negada", "associacao_invalida", "aceito_com_avisos"] as const
export type SendReason = (typeof SEND_REASONS)[number]
export const SEND_REASON_LABELS: Record<SendReason, string> = {
    recusado: "A Meta recusou o evento.",
    limite: "A Meta limitou as chamadas. O envio será repetido.",
    rede: "Não foi possível chegar à Meta. O envio será repetido.",
    sem_confirmacao: "A Meta não confirmou se recebeu.",
    interrompido: "O envio foi interrompido antes da confirmação.",
    credencial_invalida: ATTENTION_LABELS.credencial_invalida,
    permissao_negada: ATTENTION_LABELS.permissao_negada,
    associacao_invalida: ATTENTION_LABELS.associacao_invalida,
    aceito_com_avisos: "A Meta recebeu o evento com avisos. Confira os detalhes no Gerenciador de Eventos.",
}

/**
 * Canal em que a conversão aconteceu, informado por uma pessoa. `whatsapp` é o da Meta Ads — WhatsApp (ZC-100); os demais
 * são os da Meta Ads (ZC-99). `outro` = fora do WhatsApp, em um canal sem categoria própria na Meta.
 */
export const EVIDENCE_CHANNELS = ["whatsapp", "telefone", "loja", "email", "automatico", "outro"] as const
export type EvidenceChannel = (typeof EVIDENCE_CHANNELS)[number]
export const EVIDENCE_CHANNEL_LABELS: Record<EvidenceChannel, string> = { whatsapp: "WhatsApp", telefone: "Telefone", loja: "Loja física", email: "E-mail", automatico: "Automático, sem pessoa", outro: "Outro canal" }

export const DISPATCH_STATES = ["livre", "transmitindo", "aceita", "incerta"] as const
export type DispatchState = (typeof DISPATCH_STATES)[number]
/** Depois disto, um envio sem resposta gravada é dado como interrompido. Maior que o limite da chamada. */
export const DISPATCH_STALE_MS = 2 * 60_000

/** Aceito, incerto e prazo encerrado nunca voltam para a fila pelo reprocessamento. */
export const REPROCESSABLE: readonly DeliveryStatus[] = ["bloqueado", "falha"]
