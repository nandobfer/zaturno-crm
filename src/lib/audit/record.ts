import type { Types } from "mongoose"
import { AuditLog, type AcaoAuditoria as AcaoAuditoriaTipo } from "@/lib/db/models/AuditLog"
import { currentViewAsMarker } from "@/lib/auth/view-as-store"
import { currentAuditOrigin } from "@/lib/auth/token-principal-store"
import { loggerFor } from "@/lib/logger"

export interface RecordAuditInput {
    /** Empresa do evento; omita apenas para eventos globais. */
    companyId?: string | Types.ObjectId | null
    userId: string
    authId?: string
    entidade: string
    entidadeId: string
    acao: AcaoAuditoriaTipo
    antes?: Record<string, unknown>
    depois?: Record<string, unknown>
    ipAddress?: string
    userAgent?: string
    /** Marcador de simulação explícito; ausente = o da requisição em curso (se houver). */
    simulacao?: Record<string, unknown> | null
}

/** Documento da trilha, com a simulação e a origem da requisição em curso. */
export function auditEntry(input: RecordAuditInput) {
    const marker = currentViewAsMarker()
    const simulacao: Record<string, unknown> | null = input.simulacao !== undefined ? input.simulacao : marker ? { ...marker } : null
    // Ação feita pelo MCP (ZC-19): canal, token e ferramenta, para separar do uso pela interface.
    const origem = currentAuditOrigin()
    return {
        companyId: input.companyId ?? null,
        userId: input.userId,
        authId: input.authId,
        entidade: input.entidade,
        entidadeId: input.entidadeId,
        acao: input.acao,
        timestamp: new Date(),
        dadosAnteriores: input.antes,
        dadosNovos: input.depois,
        ipAddress: input.ipAddress,
        userAgent: input.userAgent,
        ...(simulacao ? { simulacao } : {}),
        ...(origem ? { origem: { ...origem } as Record<string, unknown> } : {}),
    }
}

/**
 * Registra um evento de auditoria. Nunca lança: falha de auditoria é logada com Pino e não
 * derruba a operação já persistida. Durante "visualizar como", grava o usuário REAL e o
 * marcador `simulacao` (tipo, alvo e filial).
 */
export async function recordAudit(input: RecordAuditInput): Promise<void> {
    try {
        await AuditLog.create(auditEntry(input))
    } catch (error) {
        loggerFor({ companyId: input.companyId ? String(input.companyId) : undefined, userId: input.userId }).error(
            { err: error, entidade: input.entidade, entidadeId: input.entidadeId, acao: input.acao },
            "Falha ao gravar auditoria",
        )
    }
}

/** Ações de auditoria como objeto (compatível com o código copiado do Smart Desk). */
export const AcaoAuditoria = {
    LOGIN: "LOGIN",
    LOGOUT: "LOGOUT",
    CRIAR: "CRIAR",
    ATUALIZAR: "ATUALIZAR",
    EXCLUIR: "EXCLUIR",
    MOVER: "MOVER",
    ATRIBUIR: "ATRIBUIR",
    APROVAR: "APROVAR",
    DEVOLVER: "DEVOLVER",
    ABORTAR: "ABORTAR",
    IMPORTAR: "IMPORTAR",
    OPT_OUT: "OPT_OUT",
    EXECUTAR: "EXECUTAR",
    EMITIR: "EMITIR",
    ENVIAR: "ENVIAR",
} as const satisfies Record<string, AcaoAuditoriaTipo>

/** Assinatura do Smart Desk (`dadosAnteriores`/`dadosNovos`) sobre `recordAudit`. */
export async function logAuditAction(params: {
    companyId?: string | null
    userId: string
    authId?: string
    entidade: string
    entidadeId: string
    acao: AcaoAuditoriaTipo
    dadosAnteriores?: Record<string, unknown>
    dadosNovos?: Record<string, unknown>
}): Promise<void> {
    await recordAudit({
        companyId: params.companyId ?? null,
        userId: params.userId,
        authId: params.authId,
        entidade: params.entidade,
        entidadeId: params.entidadeId,
        acao: params.acao,
        antes: params.dadosAnteriores,
        depois: params.dadosNovos,
    })
}
