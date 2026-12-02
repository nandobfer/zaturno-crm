import type { WhatsAppChannel, WhatsAppWebConnectionLabel } from "./channel"
import type { CloudApiRegistrationOutcome, CoexistenceSyncStatus, ReadReceiptMode, WhatsAppNumberOrigin, WhatsAppNumberStatus } from "./constants"

/** Uma sincronização da coexistência como a tela vê (sem ids da Meta). */
export interface CoexistenceSyncDto {
    situacao: CoexistenceSyncStatus
    motivo: string | null
    progresso: number | null
    atualizadoEm: string
}

/** Número em coexistência com o app WhatsApp Business (Cadastro incorporado, ZC-81). */
export interface CoexistenceDto {
    conectadoEm: string
    /** Ainda dá para pedir a sincronização de novo (24 h depois da conexão). */
    podeSincronizar: boolean
    contatos: CoexistenceSyncDto | null
    historico: CoexistenceSyncDto | null
}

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
    coexistencia: CoexistenceDto | null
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
    embedded_signup: "Cadastro incorporado",
}

export const COEXISTENCE_SYNC_LABELS: Record<CoexistenceSyncStatus, string> = {
    solicitada: "Solicitada",
    recebendo: "Recebendo",
    concluida: "Concluída",
    falhou: "Falhou",
    recusada: "Recusada no celular",
}

export const READ_RECEIPT_LABELS: Record<ReadReceiptMode, { label: string; description: string }> = {
    nao_enviar: { label: "Não enviar", description: "O cliente não vê os dois tracinhos azuis." },
    ao_receber: { label: "Ao receber", description: "Marca como lida assim que a mensagem chega ao CRM." },
    ao_abrir: { label: "Ao abrir a conversa", description: "Marca como lida quando alguém abre a conversa no atendimento." },
}
