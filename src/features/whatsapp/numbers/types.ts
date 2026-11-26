import type { WhatsAppChannel, WhatsAppWebConnectionLabel } from "./channel"
import type { CloudApiRegistrationOutcome, ReadReceiptMode, WhatsAppNumberOrigin, WhatsAppNumberStatus } from "./constants"

/** Número da empresa como as telas veem (sem nenhum segredo). */
export interface WhatsAppNumberDto {
    id: string
    /** Nome do número nas telas: rótulo → nome verificado → número de exibição → Phone number ID. */
    titulo: string
    rotulo: string | null
    ativo: boolean
    wabaId: string
    phoneNumberId: string
    appId: string
    displayPhoneNumber: string | null
    verifiedName: string | null
    situacao: WhatsAppNumberStatus
    situacaoMotivo: string | null
    qualidade: string | null
    limiteTier: string | null
    origem: WhatsAppNumberOrigin
    accessTokenConfigurado: boolean
    appSecretConfigurado: boolean
    cloudApiRegistration: {
        outcome: CloudApiRegistrationOutcome
        checkedAt: string
        registeredAt: string | null
        twoStepPinStored: boolean
        warning: string | null
    } | null
    confirmacaoLeitura: ReadReceiptMode
    digitando: boolean
    verificadoEm: string | null
    updatedAt: string
}

export interface WhatsAppNumbersDto {
    numbers: WhatsAppNumberDto[]
}

/**
 * Resumo de um número para escolher o número de envio (Nova conversa, campanha, configurações de envio). ZC-47: pode
 * ser um número da Meta ou uma instância de WhatsApp Web (`canal`); instância desconectada aparece com
 * `selecionavel: false`. `wabaId` só existe na Meta.
 */
export interface WhatsAppNumberOptionDto {
    id: string
    titulo: string
    verifiedName: string | null
    displayPhoneNumber: string | null
    wabaId: string | null
    situacao: WhatsAppNumberStatus
    ativo: boolean
    canal: WhatsAppChannel
    /** Só WhatsApp Web: conexão do celular. */
    conexao: WhatsAppWebConnectionLabel | null
    /** Pode ser escolhido agora (ativo e, no WhatsApp Web, conectado). */
    selecionavel: boolean
}

export const WHATSAPP_STATUS_LABELS: Record<WhatsAppNumberStatus, string> = {
    conectada: "Conectada",
    em_analise: "Em análise",
    restrita: "Restrita",
    credenciais_invalidas: "Credenciais inválidas",
}

export const WHATSAPP_ORIGIN_LABELS: Record<WhatsAppNumberOrigin, string> = {
    manual: "Manual",
    embedded_signup: "Embedded signup",
}

export const READ_RECEIPT_LABELS: Record<ReadReceiptMode, { label: string; description: string }> = {
    nao_enviar: { label: "Não enviar", description: "O cliente não vê os dois tracinhos azuis." },
    ao_receber: { label: "Ao receber", description: "Marca como lida assim que a mensagem chega ao CRM." },
    ao_abrir: { label: "Ao abrir a conversa", description: "Marca como lida quando alguém abre a conversa no atendimento." },
}
