import { createHash } from "crypto"
import type { Model } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Appointment } from "@/lib/db/models/Appointment"
import { MARKETING_POLICY_ID, MarketingPolicy, type IMarketingPolicy } from "@/lib/db/models/MarketingPolicy"
import { MarketingConsent } from "@/lib/db/models/MarketingConsent"
import { MarketingConversion } from "@/lib/db/models/MarketingConversion"
import { MarketingConversionAttempt } from "@/lib/db/models/MarketingConversionAttempt"
import { MarketingReconciliation } from "@/lib/db/models/MarketingReconciliation"
import { MarketingGoogleRequest } from "@/lib/db/models/MarketingGoogleRequest"
import { MarketingConversionEvidence } from "@/lib/db/models/MarketingConversionEvidence"
import { MarketingWebConversionEvidence } from "@/lib/db/models/MarketingWebConversionEvidence"
import { MarketingEvidence } from "@/lib/db/models/MarketingEvidence"
import { MarketingInteraction } from "@/lib/db/models/MarketingInteraction"
import { MarketingSettings } from "@/lib/db/models/MarketingSettings"
import { DomainError } from "@/lib/auth/company-route"
import type { AuthContext } from "@/lib/auth/context"
import { runAfterResponse } from "@/lib/after-response"
import { recordAudit } from "@/lib/audit/record"
import { logger } from "@/lib/logger"
import { integrationChannel, publishToChannels } from "@/lib/pusher/channels"
import { DEFAULT_RETENTION_TERMS, MARKETING_UPDATED_EVENT, RETENTION_FIELDS, type RetentionField, type RetentionTerms } from "../constants"
import { APPOINTMENT_MARK_PATH } from "../conversions/constants"
import type { PolicyUpdateInput } from "../schemas"
import type { MarketingPolicyDto, MarketingPolicyImpactDto } from "../types"
import { activeConditions, addDays, changedFields, FACTORY_POLICY, reducedFields, shortenedByDate, type ExpiryPaths, type RetentionPolicy } from "../utils/expiration"
import { publishMarketingUpdated } from "./events"

/**
 * Política global dos prazos de Marketing (ZC-93, D3/D4/D4.1). Reduzir exige a confirmação da alteração apresentada, na
 * versão apresentada; a restrição vale na hora (o vencimento efetivo é calculado do histórico) e a rotina grava os
 * vencimentos e limpa. Ampliar só vale para registros novos.
 */

const POLICY_AUDIT_ENTITY = "MarketingPolitica"

export interface RetentionTarget {
    model: Model<never>
    paths: ExpiryPaths
    where: Record<string, unknown>
}

/** Onde cada prazo mora: a coleção, os caminhos do vencimento e o filtro dos registros sujeitos a ele. */
export const RETENTION_TARGETS: Record<RetentionField, RetentionTarget> = {
    validadeAutorizacao: { model: MarketingConsent as unknown as Model<never>, paths: { marco: "manifestadaEm", venceEm: "validaAte", versao: "politicaVersao" }, where: { estado: "autorizada" } },
    retencaoEvidencias: { model: MarketingEvidence as unknown as Model<never>, paths: { marco: "ocorridaEm", venceEm: "venceEm", versao: "politicaVersao" }, where: {} },
    retencaoJornada: { model: MarketingInteraction as unknown as Model<never>, paths: { marco: "ocorridaEm", venceEm: "venceEm", versao: "politicaVersao" }, where: {} },
    retencaoComprovantes: {
        model: MarketingConsent as unknown as Model<never>,
        paths: { marco: "encerramento.em", venceEm: "encerramento.venceEm", versao: "encerramento.politicaVersao" },
        where: { "encerramento.em": { $type: "date" } },
    },
}

export const CONVERSION_PATHS: ExpiryPaths = { marco: "ocorridaEm", venceEm: "venceEm", versao: "politicaVersao" }
export const ATTEMPT_PATHS: ExpiryPaths = { marco: "em", venceEm: "venceEm", versao: "politicaVersao" }

/** Conversões (ZC-95): seguem o prazo da jornada; as tentativas, as comprovações do canal (ZC-100), os sinais do site (ZC-99) e os lotes do Google Ads (ZC-98), o das evidências. */
const CONVERSION_TARGETS: Partial<Record<RetentionField, RetentionTarget[]>> = {
    retencaoJornada: [{model:MarketingReconciliation as unknown as Model<never>,paths:{marco:"semana",versao:"politicaVersao",venceEm:"venceEm"},where:{}},
        { model: MarketingConversion as unknown as Model<never>, paths: CONVERSION_PATHS, where: {} }],
    retencaoEvidencias: [
        { model: MarketingConversionAttempt as unknown as Model<never>, paths: ATTEMPT_PATHS, where: {} },
        { model: MarketingConversionEvidence as unknown as Model<never>, paths: CONVERSION_PATHS, where: {} },
        { model: MarketingWebConversionEvidence as unknown as Model<never>, paths: CONVERSION_PATHS, where: {} },
        { model: MarketingGoogleRequest as unknown as Model<never>, paths: ATTEMPT_PATHS, where: {} },
    ],
}

/** Todas as coleções sujeitas a um prazo. */
export function retentionTargets(field: RetentionField): RetentionTarget[] {
    return [RETENTION_TARGETS[field], ...(CONVERSION_TARGETS[field] ?? [])]
}

async function readPolicy(): Promise<IMarketingPolicy | null> {
    await dbConnect()
    return (await MarketingPolicy.findById(MARKETING_POLICY_ID).lean()) as IMarketingPolicy | null
}

const toPolicy = (doc: IMarketingPolicy | null): RetentionPolicy =>
    doc ? { versao: doc.versao, prazos: doc.prazos, revisoes: doc.revisoes ?? [] } : FACTORY_POLICY

export async function getRetentionPolicy(): Promise<RetentionPolicy> {
    return toPolicy(await readPolicy())
}

const toDto = (doc: IMarketingPolicy | null): MarketingPolicyDto => ({
    versao: doc?.versao ?? 0,
    prazos: { ...(doc?.prazos ?? DEFAULT_RETENTION_TERMS) },
    pendente: (doc?.aplicadaVersao ?? 0) < (doc?.versao ?? 0),
    updatedAt: doc?.updatedAt?.toISOString() ?? null,
})

export async function getPolicyDto(): Promise<MarketingPolicyDto> {
    return toDto(await readPolicy())
}

/** Liga a confirmação à versão lida e aos prazos exatos que o administrador viu. */
export function confirmationOf(versao: number, prazos: RetentionTerms): string {
    return createHash("sha256").update(JSON.stringify([versao, ...RETENTION_FIELDS.map((field) => prazos[field])])).digest("hex")
}

const stalePolicy = () => new DomainError(409, "A política foi alterada por outra pessoa. Confira os prazos atuais e tente de novo.", "MARKETING_POLICY_CONFLICT")

/** Marcos de compromisso que a redução encurta: `[afetados, vencidos]`, pela mesma regra da prévia e da limpeza. */
function appointmentMarkImpact(policy: RetentionPolicy, field: RetentionField, days: number, now: Date): Promise<[number, number]> {
    const shortened = shortenedByDate(policy, field, APPOINTMENT_MARK_PATH, days, now)
    return Promise.all([Appointment.countDocuments(shortened), Appointment.countDocuments({ $and: [shortened, { [APPOINTMENT_MARK_PATH]: { $lte: addDays(now, -days) } }] })])
}

export async function previewPolicy(versao: number, prazos: RetentionTerms, now = new Date()): Promise<MarketingPolicyImpactDto> {
    const policy = await getRetentionPolicy()
    if (policy.versao !== versao) throw stalePolicy()
    const reduced = reducedFields(policy.prazos, prazos)
    const itens = await Promise.all(
        changedFields(policy.prazos, prazos).map(async (campo) => {
            const base = { campo, de: policy.prazos[campo], para: prazos[campo], reducao: reduced.includes(campo) }
            if (!base.reducao) return { ...base, afetados: 0, vencidos: 0 }
            try {
                const days = prazos[campo]
                const counts = await Promise.all([
                    ...retentionTargets(campo).map(async ({ model, paths, where }) => {
                        const active = { $and: [where, ...activeConditions(policy, campo, paths, now)] }
                        // Afetado = o vencimento constituído passa do novo prazo contado do marco original.
                        const sooner = { $expr: { $gt: [`$${paths.venceEm}`, { $add: [`$${paths.marco}`, days * 86_400_000] }] } }
                        return Promise.all([
                            model.countDocuments({ $and: [active, sooner] } as never),
                            model.countDocuments({ $and: [active, { [paths.marco]: { $lte: addDays(now, -days) } }] } as never),
                        ])
                    }),
                    ...(campo === "retencaoJornada" ? [appointmentMarkImpact(policy, campo, days, now)] : []),
                ])
                return { ...base, afetados: counts.reduce((sum, [affected]) => sum + affected, 0), vencidos: counts.reduce((sum, [, expired]) => sum + expired, 0) }
            } catch (error) {
                logger.warn({ err: error, campo }, "[marketing] Falha ao estimar o impacto da redução de prazo")
                return { ...base, afetados: null, vencidos: null }
            }
        }),
    )
    return { versao, itens, exigeConfirmacao: reduced.length > 0, confirmacao: confirmationOf(versao, prazos), estimativaDisponivel: itens.every((item) => item.afetados !== null) }
}

export async function updatePolicy(input: PolicyUpdateInput, auth: Pick<AuthContext, "userId" | "authId">, now = new Date()): Promise<MarketingPolicyDto> {
    const before = await readPolicy()
    const policy = toPolicy(before)
    if (policy.versao !== input.versao) throw stalePolicy()
    if (changedFields(policy.prazos, input.prazos).length === 0) return toDto(before)
    const reduced = reducedFields(policy.prazos, input.prazos)
    if (reduced.length > 0 && input.confirmacao !== confirmationOf(input.versao, input.prazos)) {
        throw new DomainError(409, "Confirme a redução dos prazos antes de salvar.", "MARKETING_REDUCTION_CONFIRMATION_REQUIRED", { campos: reduced })
    }
    const versao = policy.versao + 1
    const change = { $set: { versao, prazos: input.prazos, updatedAt: now }, $push: { revisoes: { versao, prazos: input.prazos, em: now, por: auth.userId } } }
    let saved: IMarketingPolicy | null
    try {
        saved = (await MarketingPolicy.findOneAndUpdate({ _id: MARKETING_POLICY_ID, versao: policy.versao }, change, { returnDocument: "after", upsert: !before }).lean()) as IMarketingPolicy | null
    } catch (error) {
        if ((error as { code?: number }).code === 11000) throw stalePolicy()
        throw error
    }
    if (!saved) throw stalePolicy()
    await recordAudit({
        userId: auth.userId,
        authId: auth.authId,
        entidade: POLICY_AUDIT_ENTITY,
        entidadeId: MARKETING_POLICY_ID,
        acao: "ATUALIZAR",
        antes: { versao: policy.versao, ...policy.prazos },
        depois: { versao, ...input.prazos, reducaoConfirmada: reduced },
    })
    await publishToChannels([integrationChannel("marketing")], MARKETING_UPDATED_EVENT, { versao })
    runAfterResponse("marketing-politica", async () => {
        const companies = (await MarketingSettings.find({ ativo: true }).select("companyId").lean()) as Array<{ companyId: unknown }>
        for (const { companyId } of companies) await publishMarketingUpdated(String(companyId))
        if (reduced.length > 0) await (await import("./retention-service")).runMarketingRoutine()
    })
    return toDto(saved)
}
