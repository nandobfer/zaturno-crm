import type { ClientSession, Types } from "mongoose"
import { auditEntry, type RecordAuditInput } from "@/lib/audit/record"
import { AuditLog } from "@/lib/db/models/AuditLog"
import { MarketingActivationAudit, type IMarketingActivationAudit } from "@/lib/db/models/MarketingActivationAudit"
import { logger, loggerFor } from "@/lib/logger"

/** Grava a decisão junto da ativação: falhar aqui desfaz a ativação. */
export async function stageActivationAudit({ _id, companyId, revisao }: { _id: Types.ObjectId; companyId: Types.ObjectId; revisao: number }, input: RecordAuditInput, session?: ClientSession): Promise<void> {
    await MarketingActivationAudit.create([{ companyId, conexaoId: _id, revisao, acao: "ativacao", evento: auditEntry(input), copiadaEm: null }], { session })
}

/** Leva à trilha o que ainda não chegou. O mesmo `_id` nos dois lados impede a cópia dupla. Nunca lança: a rotina repete. */
export async function flushActivationAudits(conexaoId?: Types.ObjectId): Promise<void> {
    try {
        const rows = (await MarketingActivationAudit.find({ copiadaEm: null, ...(conexaoId ? { conexaoId } : {}) }).sort({ _id: 1 }).limit(100).lean()) as IMarketingActivationAudit[]
        for (const row of rows) await copy(row)
    } catch (error) {
        logger.error({ err: error }, "[marketing] Auditorias de ativação não lidas")
    }
}

async function copy({ _id, companyId, evento }: IMarketingActivationAudit): Promise<void> {
    try {
        await AuditLog.create({ ...evento, _id }).catch((error: { code?: number }) => {
            if (error.code !== 11000) throw error
        })
        await MarketingActivationAudit.updateOne({ _id, companyId }, { $set: { copiadaEm: new Date() } })
    } catch (error) {
        loggerFor({ companyId: String(companyId), module: "marketing" }).error({ err: error, auditoriaId: String(_id) }, "[marketing] Auditoria de ativação ainda não copiada")
    }
}
