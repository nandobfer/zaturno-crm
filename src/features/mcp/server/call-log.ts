import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { McpCallLog } from "@/lib/db/models/McpCallLog"
import { loggerFor } from "@/lib/logger"

export interface McpCallRecord {
    tokenId: string
    userId: string
    companyId?: string | null
    ferramenta: string
    ok: boolean
    status?: number | null
    codigo?: string | null
    duracaoMs: number
}

/**
 * Registra a chamada (diagnóstico): ferramenta, resultado, código e duração — nunca argumentos nem resposta.
 * Nunca lança: falha no registro só vai para o log.
 */
export async function recordMcpCall(record: McpCallRecord): Promise<void> {
    const log = loggerFor({ userId: record.userId, companyId: record.companyId ?? undefined })
    log.info({ mcp: { ferramenta: record.ferramenta, ok: record.ok, status: record.status ?? null, codigo: record.codigo ?? null, duracaoMs: record.duracaoMs } }, "Chamada de ferramenta MCP")
    try {
        await dbConnect()
        await McpCallLog.create({
            tokenId: new Types.ObjectId(record.tokenId),
            userId: record.userId,
            companyId: record.companyId && Types.ObjectId.isValid(record.companyId) ? new Types.ObjectId(record.companyId) : null,
            ferramenta: record.ferramenta,
            ok: record.ok,
            status: record.status ?? null,
            codigo: record.codigo ?? null,
            duracaoMs: record.duracaoMs,
            em: new Date(),
        })
    } catch (error) {
        log.error({ err: error, ferramenta: record.ferramenta }, "Falha ao registrar chamada MCP")
    }
}
