import { decryptSecret, encryptSecret } from "@/lib/crypto/secretBox"
import { inTransaction } from "@/lib/db/transaction"
import type { IMarketingSite } from "@/lib/db/models/MarketingSite"
import { MarketingTransfer, type IMarketingTransfer } from "@/lib/db/models/MarketingTransfer"
import { getRetentionPolicy } from "../../services/policy-service"
import { addDays, type RetentionPolicy } from "../../utils/expiration"
import { BROWSER_STORAGE_DAYS, TRANSFER_MS } from "../constants"
import type { TransferInput, TransferRedeemInput } from "../schemas"
import { hashCredential } from "./signing"
import { attributionFromProof, isManifestationRevoked, lockManifestation, permittedOrigin, proofAddress, recordCrossing, sameChoice, type WebAttribution } from "./web-consent"

/** Travessia da origem entre os endereços autorizados de um site (ZC-94), sem rastreador na URL. */
export const storageDays = ({ prazos }: RetentionPolicy) => Math.min(BROWSER_STORAGE_DAYS, prazos.retencaoEvidencias, prazos.validadeAutorizacao)

interface TransferData {
    comprovante: string
    expiraEm: string
    origem: WebAttribution
}
export interface TransferredOriginDto extends Pick<WebAttribution, "manifestacaoId" | "manifestadaEm" | "textos" | "visitas"> {
    comprovante: string
    expiraEm: string
}

/** Sem autorização em vigor não há o que levar; o código repetido não muda o primeiro. */
export async function createTransfer(site: IMarketingSite, input: Pick<TransferInput, "codigo" | "destino" | "expiraEm" | "atribuicao">, now = new Date()): Promise<void> {
    const proven = attributionFromProof(site, input.atribuicao, now)
    const origem = proven && (await permittedOrigin(String(site.companyId), proven))
    if (!origem) return
    const policy = await getRetentionPolicy()
    // O destino nunca guarda por mais tempo que o endereço de saída, nem além do prazo da empresa.
    const limit = Math.min(Date.parse(input.expiraEm), addDays(new Date(origem.manifestadaEm), storageDays(policy)).getTime())
    if (limit <= now.getTime()) return
    const data: TransferData = { comprovante: input.atribuicao.comprovante, expiraEm: new Date(limit).toISOString(), origem }
    const dados = encryptSecret(JSON.stringify(data))
    try {
        await inTransaction(async (session) => {
            if (!(await lockManifestation(site.companyId, origem, policy, now, session))) return
            await MarketingTransfer.create([{ companyId: site.companyId, siteId: site._id, codigoHash: hashCredential(input.codigo), destino: input.destino, manifestacaoId: origem.manifestacaoId, dados, expiraEm: new Date(now.getTime() + TRANSFER_MS) }], { session })
        })
    } catch (error) {
        if ((error as { code?: number }).code !== 11000) throw error
    }
}

export interface RedeemDto {
    origem: TransferredOriginDto | null
    /** Não adianta repetir. Falso quando o código ainda não chegou (ou já não existe). */
    encerrada: boolean
}
const REFUSED: RedeemDto = { origem: null, encerrada: true }

/**
 * Só no endereço de destino e com a autorização emitida nele: as visitas não saem antes dessa conferência. O código fica
 * preso à primeira autorização que o resgata, que pode repetir (a página pode fechar antes da resposta) até confirmar.
 */
export async function redeemTransfer(site: IMarketingSite, { codigo, comprovante, aplicada }: Pick<TransferRedeemInput, "codigo" | "comprovante" | "aplicada">, destino: string, now = new Date()): Promise<RedeemDto> {
    const companyId = String(site.companyId)
    const choice = attributionFromProof(site, { comprovante, visitas: [] }, now)
    if (!choice || proofAddress(site, comprovante) !== destino) return REFUSED
    const policy = await getRetentionPolicy()
    if (!(await lockManifestation(site.companyId, choice, policy, now))) return REFUSED
    const where = { companyId: site.companyId, siteId: site._id, codigoHash: hashCredential(codigo), destino, expiraEm: { $gt: now } }
    if (aplicada) {
        await MarketingTransfer.deleteOne({ ...where, resgatadoPor: choice.manifestacaoId })
        return REFUSED
    }
    const transfer = (await MarketingTransfer.findOne(where).lean()) as IMarketingTransfer | null
    if (!transfer) return { origem: null, encerrada: false }
    const data = JSON.parse(decryptSecret(transfer.dados)) as TransferData
    const { textos } = data.origem
    if (!sameChoice(choice, data.origem)) return REFUSED
    // As duas autorizações são conferidas de novo junto da reserva: a revogação disputa os mesmos registros, então ou ela impede a reserva, ou a encontra e apaga.
    const reserved = await inTransaction(async (session) => {
        for (const origin of [choice, data.origem]) if (!(await lockManifestation(site.companyId, origin, policy, now, session))) return null
        const held = await MarketingTransfer.findOneAndUpdate({ ...where, _id: transfer._id, resgatadoPor: { $in: [null, choice.manifestacaoId] } }, { $set: { resgatadoPor: choice.manifestacaoId } }, { session }).lean()
        if (held) await recordCrossing(site.companyId, choice.manifestacaoId, data.origem.manifestacaoId, session)
        return held
    })
    if (!reserved) return REFUSED
    const permitted = await permittedOrigin(companyId, data.origem)
    if (!permitted) return REFUSED
    // Última leitura antes de responder: as visitas já estão em memória, e apagar a reserva não as alcança.
    const revoked = await Promise.all([choice, data.origem].map((origin) => isManifestationRevoked(companyId, origin.manifestacaoId)))
    if (revoked.includes(true)) return REFUSED
    const { manifestacaoId, manifestadaEm, visitas } = permitted
    return { origem: { comprovante: data.comprovante, expiraEm: data.expiraEm, manifestacaoId, manifestadaEm, textos, visitas }, encerrada: true }
}
