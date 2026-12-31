import { observeReferenceIssued } from "@/lib/analytics/metrics"
import { DomainError } from "@/lib/auth/company-route"
import { encryptSecret } from "@/lib/crypto/secretBox"
import { inTransaction } from "@/lib/db/transaction"
import { loggerFor } from "@/lib/logger"
import type { IMarketingSite } from "@/lib/db/models/MarketingSite"
import { MarketingWhatsAppButton, type IMarketingWhatsAppButton } from "@/lib/db/models/MarketingWhatsAppButton"
import { MarketingWhatsAppReference, type IMarketingWhatsAppReference } from "@/lib/db/models/MarketingWhatsAppReference"
import { getRetentionPolicy } from "../../services/policy-service"
import { expiredByDate, newExpiry, type RetentionPolicy } from "../../utils/expiration"
import { REFERENCE, REFERENCE_LIMITS } from "../constants"
import type { ReferenceInput } from "../schemas"
import { codeFromDigest } from "../utils/whatsapp-reference"
import { isAdvertisingVisit } from "../utils/visits"
import { consumeDailyQuota, consumeSiteRate } from "./rate-limit"
import { fingerprint, hashCredential, referenceDigest } from "./signing"
import { attributionFromProof, lockManifestation, permittedOrigin, type WebAttribution } from "./web-consent"
import { findDestination, type WhatsAppDestination } from "./whatsapp-destination"

/**
 * Emissão da referência que liga uma visita autorizada à conversa do WhatsApp (ZC-97). O código é reproduzido a partir da
 * solicitação e nunca é gravado; as visitas ficam cifradas até o vínculo, a revogação ou o vencimento.
 */
export interface ReferenceDto {
    /** `null` = nada a identificar: o link do site segue como está. */
    referencia: string | null
    expiraEm: string | null
}
const NONE: ReferenceDto = { referencia: null, expiraEm: null }
const MAX_DERIVATIONS = 64

export const referenceHash = (companyId: string, code: string) => fingerprint("referencia", companyId, code)

/** Códigos possíveis de uma solicitação, na ordem: quase sempre vale o primeiro. */
function* codesOf(site: Pick<IMarketingSite, "_id" | "companyId">, solicitacao: string): Generator<string> {
    for (let i = 0; i < MAX_DERIVATIONS; i++) {
        const code = codeFromDigest(referenceDigest(String(site.companyId), `${String(site._id)}:${solicitacao}:${i}`))
        if (code) yield code
    }
}

export class ReferenceLimitError extends DomainError {
    constructor() {
        super(429, "Muitas chamadas. Aguarde um minuto e tente de novo.", "RATE_LIMITED")
    }
}

interface Prepared {
    origin: WebAttribution
    manifestacoes: string[]
    visitaEm: Date
    visitaId: string
    expiraEm: Date
}

/** A origem que a referência carrega, só com comprovantes válidos do site e ao menos uma visita publicitária. */
async function prepare(site: IMarketingSite, { atribuicao, outrosComprovantes }: ReferenceInput, policy: RetentionPolicy, now: Date): Promise<Prepared | null> {
    const proven = attributionFromProof(site, atribuicao, now)
    if (!proven) return null
    const others = outrosComprovantes.map((comprovante) => attributionFromProof(site, { comprovante, visitas: [] }, now))
    if (others.includes(null)) return null
    const permitted = await permittedOrigin(String(site.companyId), proven)
    const visitas = (permitted?.visitas ?? []).filter(isAdvertisingVisit).sort((a, b) => Date.parse(a.em) - Date.parse(b.em))
    const last = visitas.at(-1)
    if (!permitted || !last) return null
    const proofs = [proven, ...others.filter((item) => item !== null)]
    const manifestadaEm = proofs.map((item) => item.manifestadaEm).sort((a, b) => Date.parse(a) - Date.parse(b))[0]!
    const visitaEm = new Date(last.em)
    const limits = [now.getTime() + REFERENCE.validadeMs, newExpiry(policy, "validadeAutorizacao", new Date(manifestadaEm)).venceEm.getTime(), ...(["retencaoEvidencias", "retencaoJornada"] as const).map((field) => newExpiry(policy, field, visitaEm).venceEm.getTime())]
    const expiraEm = new Date(Math.min(...limits))
    if (expiraEm <= now) return null
    const visitaId = hashCredential(visitas.map((visit) => visit.id).join("."))
    return { origin: { ...permitted, manifestadaEm, visitas }, manifestacoes: [...new Set(proofs.map((item) => item.manifestacaoId))], visitaEm, visitaId, expiraEm }
}

const conflict = () => new DomainError(409, "Este identificador já foi usado em outra solicitação", "REFERENCE_CONFLICT")

/** Repetição da mesma solicitação: devolve o mesmo código enquanto ele puder ser usado. */
function repeated(site: IMarketingSite, existing: IMarketingWhatsAppReference, button: IMarketingWhatsAppButton, destination: WhatsAppDestination, prepared: Prepared, now: Date): ReferenceDto {
    const same = String(existing.buttonId) === String(button._id) && existing.destinoRef === destination.ref && existing.visitaId === prepared.visitaId && prepared.manifestacoes.every((id) => existing.manifestacoes.includes(id))
    if (!same) throw conflict()
    if (existing.estado !== "pendente" || existing.expiraEm <= now) return NONE
    for (const code of codesOf(site, existing.solicitacao)) if (referenceHash(String(site.companyId), code) === existing.codigoHash) return { referencia: code, expiraEm: existing.expiraEm.toISOString() }
    return NONE
}

async function consumeLimits(site: IMarketingSite, trafego: string, now: Date): Promise<void> {
    const companyId = String(site.companyId)
    const scope = `referencia:${site.publicId}`
    // Do mais específico ao geral: quem já excedeu o próprio limite não gasta o dos demais.
    if (!(await consumeSiteRate(companyId, `${scope}:${trafego}`, REFERENCE_LIMITS.trafegoPorMinuto, now))) throw new ReferenceLimitError()
    if (!(await consumeSiteRate(companyId, scope, REFERENCE_LIMITS.sitePorMinuto, now))) throw new ReferenceLimitError()
    if (!(await consumeDailyQuota(companyId, "referencias", REFERENCE_LIMITS.empresaPorDia, now))) throw new ReferenceLimitError()
    if (!(await consumeDailyQuota(null, "referencias", REFERENCE_LIMITS.geralPorDia, now))) throw new ReferenceLimitError()
}

export async function issueReference(site: IMarketingSite, input: ReferenceInput, trafego: string, now = new Date()): Promise<ReferenceDto> {
    const companyId = String(site.companyId)
    const button = (await MarketingWhatsAppButton.findOne({ companyId: site.companyId, siteId: site._id, identificador: input.botao }).lean()) as IMarketingWhatsAppButton | null
    if (!button) throw new DomainError(404, "Botão não encontrado neste site", "BUTTON_NOT_FOUND")
    if (!site.ativo || !button.ativo) return NONE
    const policy = await getRetentionPolicy()
    const prepared = await prepare(site, input, policy, now)
    if (!prepared) return NONE
    const destination = await findDestination(companyId, String(button.whatsappNumberId))
    if (destination?.situacao !== "disponivel" || !destination.telefone) return NONE

    const where = { companyId: site.companyId, siteId: site._id, solicitacao: input.solicitacao }
    const find = async () => (await MarketingWhatsAppReference.findOne(where).lean()) as IMarketingWhatsAppReference | null
    const existing = await find()
    if (existing) return repeated(site, existing, button, destination, prepared, now)
    await consumeLimits(site, trafego, now)

    const { origin, manifestacoes, visitaEm, visitaId, expiraEm } = prepared
    const dados = encryptSecret(JSON.stringify(origin))
    for (const code of codesOf(site, input.solicitacao)) {
        try {
            const created = await inTransaction(async (session) => {
                // O mesmo registro que a revogação escreve: ou ela impede a emissão, ou encontra a referência e a invalida.
                for (const manifestacaoId of manifestacoes) if (!(await lockManifestation(site.companyId, { manifestacaoId, manifestadaEm: origin.manifestadaEm }, policy, now, session))) return false
                await MarketingWhatsAppReference.create(
                    [
                        {
                            ...where,
                            buttonId: button._id,
                            buttonVersao: button.versao,
                            whatsappNumberId: button.whatsappNumberId,
                            canal: destination.canal,
                            destinoRef: destination.ref,
                            destinoTelefone: destination.telefone,
                            codigoHash: referenceHash(companyId, code),
                            manifestacoes,
                            manifestadaEm: new Date(origin.manifestadaEm),
                            visitaEm,
                            visitaId,
                            dados,
                            estado: "pendente",
                            emitidaEm: now,
                            expiraEm,
                            descarteEm: new Date(expiraEm.getTime() + REFERENCE.retomadaMs),
                        },
                    ],
                    { session },
                )
                return true
            })
            if (!created) return NONE
            observeReferenceIssued()
            await MarketingWhatsAppButton.updateOne({ _id: button._id, companyId: site.companyId }, { $inc: { emitidas: 1 }, $set: { detectadoEm: now } }).catch((error: unknown) => loggerFor({ companyId, module: "marketing" }).warn({ err: error }, "[marketing] Contagem da referência não gravada"))
            return { referencia: code, expiraEm: expiraEm.toISOString() }
        } catch (error) {
            if ((error as { code?: number }).code !== 11000) throw error
            // A mesma solicitação concluiu ao lado; senão, o código já existe na empresa e vale o próximo.
            const winner = await find()
            if (winner) return repeated(site, winner, button, destination, prepared, now)
        }
    }
    return NONE
}

/** Encerra as pendentes cuja autorização ou visita passou do prazo da política; as demais saem sozinhas em `descarteEm`. */
export async function expireReferences(policy: RetentionPolicy, now = new Date()): Promise<number> {
    const result = await MarketingWhatsAppReference.updateMany(
        { estado: "pendente", $or: [expiredByDate(policy, "validadeAutorizacao", "manifestadaEm", now), expiredByDate(policy, "retencaoEvidencias", "visitaEm", now)] },
        { $set: { estado: "expirada", dados: null } },
    )
    return result?.modifiedCount ?? 0
}
