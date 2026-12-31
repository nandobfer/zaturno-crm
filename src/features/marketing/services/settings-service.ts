import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { MarketingSettings, type IMarketingConsentText, type IMarketingSettings } from "@/lib/db/models/MarketingSettings"
import { WhatsAppNumber } from "@/lib/db/models/WhatsAppNumber"
import { DomainError, fieldDomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { recordAudit } from "@/lib/audit/record"
import { loggerFor } from "@/lib/logger"
import { getCompanyPlanContext } from "@/features/company-plan/services/company-plan-service"
import { planLimitOf } from "@/features/company-plan/utils/resolve"
import { CONSENT_PURPOSE_LABELS, CONSENT_PURPOSES, MARKETING_UNAVAILABLE_MESSAGE, type ConsentPurpose } from "../constants"
import { awaitDepartures } from "../conversions/services/meta-departure"
import type { MarketingSettingsPatch } from "../schemas"
import type { MarketingConsentTextDto, MarketingSettingsDto } from "../types"
import { assertCanConfigureMarketing, assertCanReadSettings } from "./access"
import { publishMarketingUpdated } from "./events"
import { getRetentionPolicy } from "./policy-service"

/** Marketing da empresa (ZC-93): nasce desligado; ligar exige plano e o texto de cada finalidade habilitada. */

const DEFAULTS: Omit<IMarketingSettings, "_id" | "companyId"> = { ativo: false, ativadoEm: null, finalidades: ["atribuicao"], textos: [], versao: 0, usos: 0, updatedBy: null, updatedAt: null }

export async function loadMarketingSettings(companyId: string): Promise<Omit<IMarketingSettings, "_id" | "companyId">> {
    await dbConnect()
    const doc = (await MarketingSettings.findOne({ companyId: new Types.ObjectId(companyId) }).lean()) as IMarketingSettings | null
    return doc ? { ...DEFAULTS, ...doc } : DEFAULTS
}

/** Só 0 no plano deixa indisponível; plano sem o benefício declarado segue sem bloqueio. */
export async function marketingPlanAvailability(companyId: string, now = new Date()): Promise<{ available: boolean; reason: string | null }> {
    const { resolved } = await getCompanyPlanContext(companyId, now)
    return planLimitOf(resolved.plano, "marketing") === 0 ? { available: false, reason: MARKETING_UNAVAILABLE_MESSAGE } : { available: true, reason: null }
}

/** A empresa pode guardar a origem publicitária agora? */
export async function isCollectionEnabled(companyId: string): Promise<boolean> {
    const settings = await loadMarketingSettings(companyId)
    return settings.ativo && settings.finalidades.includes("atribuicao") && (await marketingPlanAvailability(companyId)).available
}

export function currentText(textos: readonly IMarketingConsentText[], finalidade: ConsentPurpose): IMarketingConsentText | null {
    return textos.filter((item) => item.finalidade === finalidade).sort((a, b) => b.versao - a.versao)[0] ?? null
}

const textDto = (item: IMarketingConsentText): MarketingConsentTextDto => ({ versao: item.versao, finalidade: item.finalidade, texto: item.texto, criadoEm: item.criadoEm.toISOString() })

/** Quantos números ativos da empresa também atendem outra empresa (a origem deles não confirma o anunciante). */
async function countSharedNumbers(companyId: string): Promise<number> {
    const own = (await WhatsAppNumber.find({ companyId: new Types.ObjectId(companyId), ativo: { $ne: false } }).select("phoneNumberId").lean()) as Array<{ phoneNumberId: string }>
    if (own.length === 0) return 0
    const shared = await WhatsAppNumber.distinct("phoneNumberId", { phoneNumberId: { $in: own.map((item) => item.phoneNumberId) }, companyId: { $ne: new Types.ObjectId(companyId) }, ativo: { $ne: false } })
    return shared.length
}

async function toDto(companyId: string): Promise<MarketingSettingsDto> {
    const [settings, plano, policy, numerosCompartilhados] = await Promise.all([loadMarketingSettings(companyId), marketingPlanAvailability(companyId), getRetentionPolicy(), countSharedNumbers(companyId)])
    const textos = Object.fromEntries(CONSENT_PURPOSES.map((purpose) => [purpose, currentText(settings.textos, purpose)])) as Record<ConsentPurpose, IMarketingConsentText | null>
    return {
        indicadores:settings.indicadores,
        ativo: settings.ativo,
        plano,
        finalidades: [...settings.finalidades],
        textos: { atribuicao: textos.atribuicao && textDto(textos.atribuicao), compartilhamento: textos.compartilhamento && textDto(textos.compartilhamento) },
        historicoTextos: [...settings.textos].sort((a, b) => b.criadoEm.getTime() - a.criadoEm.getTime()).map(textDto),
        prazos: { ...policy.prazos },
        numerosCompartilhados,
        versao: settings.versao,
        updatedAt: settings.updatedAt?.toISOString() ?? null,
    }
}

export async function getMarketingSettings(ctx: CompanyContext): Promise<MarketingSettingsDto> {
    assertCanReadSettings(ctx)
    return toDto(ctx.companyId)
}

const auditView = (settings: Pick<IMarketingSettings, "indicadores" | "ativo" | "finalidades" | "textos">) => ({
    indicadores:settings.indicadores,
    ativo: settings.ativo,
    finalidades: [...settings.finalidades],
    textos: Object.fromEntries(CONSENT_PURPOSES.map((purpose) => [purpose, currentText(settings.textos, purpose)?.versao ?? null])),
})

export async function updateMarketingSettings(ctx: CompanyContext, patch: MarketingSettingsPatch, now = new Date()): Promise<MarketingSettingsDto> {
    await assertCanConfigureMarketing(ctx)
    const before = await loadMarketingSettings(ctx.companyId)
    const conflict = () => new DomainError(409, "A configuração foi alterada por outra pessoa. Recarregue e tente de novo.", "MARKETING_SETTINGS_CONFLICT")
    if (before.versao !== patch.versao) throw conflict()
    const textos = [...before.textos]
    for (const finalidade of CONSENT_PURPOSES) {
        const texto = patch.textos?.[finalidade]
        const current = currentText(textos, finalidade)
        if (texto && texto !== current?.texto) textos.push({ versao: (current?.versao ?? 0) + 1, finalidade, texto, criadoEm: now, criadoPor: ctx.auth.userId })
    }
    if(patch.indicadores){
      const {listEvents}=await import('../conversions/services/event-definition-service')
      const {eventos}=await listEvents(ctx)
      for(const key of ['qualificados','demonstracoes'] as const){
        if(patch.indicadores[key].some(id=>!eventos.some(e=>e.id===id && e.situacao==="ativo" && e.referenciaNome && e.acontecimento===(key==='qualificados'?'entrada_coluna':'compromisso'))))throw new DomainError(422,'Escolha eventos ativos e compatíveis com cada indicador.')
      }
    }
    const next = { indicadores:patch.indicadores??before.indicadores, ativo: patch.ativo ?? before.ativo, finalidades: patch.finalidades ? CONSENT_PURPOSES.filter((item) => patch.finalidades!.includes(item)) : before.finalidades, textos }
    if (next.ativo) {
        // Desligar é sempre possível; ligar (ou manter ligado mudando algo) exige os requisitos.
        if (!before.ativo) {
            const plan = await marketingPlanAvailability(ctx.companyId, now)
            if (!plan.available) throw new DomainError(409, plan.reason!, "MARKETING_PLAN_UNAVAILABLE")
        }
        if (next.finalidades.length === 0) throw new DomainError(422, "Habilite ao menos uma finalidade para usar o Marketing.", "MARKETING_PURPOSE_REQUIRED")
        const missing = next.finalidades.find((purpose) => !currentText(textos, purpose))
        if (missing) throw fieldDomainError(422, `Escreva o texto de "${CONSENT_PURPOSE_LABELS[missing]}" antes de ligar o Marketing.`, "MARKETING_TEXT_REQUIRED", `textos.${missing}`)
    }
    try {
        const saved = await MarketingSettings.findOneAndUpdate(
            { companyId: new Types.ObjectId(ctx.companyId), versao: before.versao },
            { $set: { ...next, ativadoEm: next.ativo ? (before.ativadoEm ?? now) : null, updatedBy: ctx.auth.userId, updatedAt: now }, $inc: { versao: 1 } },
            // `$setOnInsert` da versão viria em conflito com o `$inc`: o documento novo nasce na versão 1.
            { upsert: before.updatedAt === null && before.versao === 0, returnDocument: "after", setDefaultsOnInsert: false },
        ).lean()
        if (!saved) throw conflict()
    } catch (error) {
        if ((error as { code?: number }).code === 11000) throw conflict()
        throw error
    }
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: "MarketingConfiguracao", entidadeId: ctx.companyId, acao: "ATUALIZAR", antes: auditView(before), depois: auditView(next) })
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId, module: "marketing" }).info({ ativo: next.ativo }, "[marketing] Configuração alterada")
    // Desligar só conclui depois das chamadas à Meta já autorizadas.
    if (!next.ativo || !next.finalidades.includes("compartilhamento")) await awaitDepartures(new Types.ObjectId(ctx.companyId))
    await publishMarketingUpdated(ctx.companyId)
    return toDto(ctx.companyId)
}
