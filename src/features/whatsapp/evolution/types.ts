import type { PlanTotalUsageDto } from "@/features/company-plan/types"
import type { ReadReceiptMode } from "../numbers/constants"
import type { PhoneReplyMode, WhatsAppWebConnection } from "./constants"

/** QR code ou código de pareamento em andamento (só enquanto aguarda a leitura). */
export interface WhatsAppWebQrDto {
    mode: "qr" | "pairing"
    /** Imagem `data:image/png;base64,…` do QR (modo `qr`). */
    base64: string | null
    /** Código de pareamento (modo `pairing`). */
    pairingCode: string | null
    count: number
    limit: number
    generatedAt: string
    expiresAt: string
}

export interface WhatsAppWebProfileDto {
    name: string | null
    number: string | null
    pictureUrl: string | null
}

/** Instância de WhatsApp Web como as telas veem (sem segredo). */
export interface WhatsAppWebInstanceDto {
    id: string
    rotulo: string
    titulo: string
    ativo: boolean
    state: WhatsAppWebConnection
    profile: WhatsAppWebProfileDto | null
    numero: string | null
    qr: WhatsAppWebQrDto | null
    qrLimitReached: boolean
    /** Celular já conectado em outra instância ou cadastrado na Meta: a conexão foi desfeita. */
    conflito: string | null
    webhook: { registrado: boolean; erro: string | null }
    confirmacaoLeitura: ReadReceiptMode
    digitando: boolean
    respostaCelular: { modo: PhoneReplyMode; minutos: number }
    criaLeads: boolean
    criadaEm: string
    criadaPor: string | null
    /** A consulta ao vivo falhou (o estado mostrado é o último conhecido). */
    indisponivel: boolean
}

export interface WhatsAppWebInstancesDto {
    instances: WhatsAppWebInstanceDto[]
    /** Servidor do WhatsApp Web configurado e no ar: sem ele, criar e conectar ficam bloqueados. */
    disponivel: boolean
    /** Uso da feature `instancias_whatsapp_web` do plano (mesma contagem da guarda). */
    uso: PlanTotalUsageDto
}

/** Resultado da criação: a instância e o registro automático do webhook. */
export interface CreateWhatsAppWebInstanceResult {
    instance: WhatsAppWebInstanceDto
    webhook: { ok: boolean; erro: string | null }
}

export interface WhatsAppWebHistorySyncDto {
    id: string
    status: "pendente" | "executando" | "concluida" | "falhou"
    totalConversas: number
    conversaAtual: number
    conversas: number
    mensagens: number
    erro: string | null
    iniciadaEm: string
    concluidaEm: string | null
}
