import { decryptSecret, encryptSecret } from "@/lib/crypto/secretBox"
import { inTransaction } from "@/lib/db/transaction"
import type { IMarketingSite } from "@/lib/db/models/MarketingSite"
import { MarketingTransfer, type IMarketingTransfer } from "@/lib/db/models/MarketingTransfer"
import { getRetentionPolicy } from "../../services/policy-service"
import { addDays, type RetentionPolicy } from "../../utils/expiration"
import { BROWSER_STORAGE_DAYS, TRANSFER_MS } from "../constants"
import type { TransferInput, TransferRedeemInput } from "../schemas"
import { hashCredential } from "./signing"
import { attributionFromProof, isManifestationRevoked, lockManifestation, permittedOrigin, type WebAttribution } from "./web-consent"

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

/** Uso único, só no endereço de destino e só com a autorização dada nele: as visitas não saem antes dessa conferência. */
export async function redeemTransfer(site: IMarketingSite, { codigo, comprovante }: Pick<TransferRedeemInput, "codigo" | "comprovante">, destino: string, now = new Date()): Promise<RedeemDto> {
    const companyId = String(site.companyId)
    const choice = attributionFromProof(site, { comprovante, visitas: [] }, now)
    if (!choice || !(await lockManifestation(site.companyId, choice, await getRetentionPolicy(), now))) return REFUSED
    const where = { companyId: site.companyId, siteId: site._id, codigoHash: hashCredential(codigo), destino, expiraEm: { $gt: now } }
    const transfer = (await MarketingTransfer.findOne(where).lean()) as IMarketingTransfer | null
    if (!transfer) return { origem: null, encerrada: false }
    const data = JSON.parse(decryptSecret(transfer.dados)) as TransferData
    const { textos } = data.origem
    if (choice.textos.atribuicao !== textos.atribuicao || choice.textos.compartilhamento !== textos.compartilhamento) return REFUSED
    const taken = await MarketingTransfer.findOneAndDelete({ ...where, _id: transfer._id }).lean()
    if (!taken || (await isManifestationRevoked(companyId, transfer.manifestacaoId))) return REFUSED
    const permitted = await permittedOrigin(companyId, data.origem)
    if (!permitted) return REFUSED
    const { manifestacaoId, manifestadaEm, visitas } = permitted
    return { origem: { comprovante: data.comprovante, expiraEm: data.expiraEm, manifestacaoId, manifestadaEm, textos, visitas }, encerrada: true }
}
