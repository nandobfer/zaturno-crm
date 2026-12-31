import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { AlertSettings, type IAlertSettings } from "@/lib/db/models/AlertSettings"
import { recordAudit } from "@/lib/audit/record"
import type { CompanyContext } from "@/lib/auth/context"
import { loggerFor } from "@/lib/logger"
import { getVisitSettings } from "@/features/visits/services/visit-settings-service"
import type { VisitCycle } from "@/features/visits/constants"
import { ACTIVE_ALERT_TYPES, ALERT_TYPE_DEFS, ALERT_TYPES, ALERT_UNIT_LABELS, NO_OWN_DEADLINE, VISITS_OFF_NOTICE, isActiveAlertType, type ActiveAlertType } from "../constants"
import type { AlertSettingsInput } from "../schemas"
import { parseCostAlertConfig } from "@/features/whatsapp/costs/alert-config"
import { WHATSAPP_COST_ALERT_TYPE } from "@/features/whatsapp/costs/keys"
import type { AlertSettingsDto, AlertTypeSettingDto } from "../types"

/**
 * Configurações › Alertas (#166). Sem documento (ou tipo ausente), cada tipo que funciona vem ligado
 * com o prazo padrão. "Visita atrasada" só funciona com as Visitas ligadas na empresa.
 */

/** `config`: configuração própria do tipo (só o custo do WhatsApp, ZC-45). */
export type ResolvedAlertSettings = Record<ActiveAlertType, { ligado: boolean; prazo: number; config?: unknown }>

function resolve(stored: IAlertSettings | null): ResolvedAlertSettings {
    return Object.fromEntries(
        ACTIVE_ALERT_TYPES.map((tipo) => {
            const saved = stored?.tipos?.[tipo] as (IAlertSettings["tipos"][string] & { config?: unknown }) | undefined
            const def = ALERT_TYPE_DEFS[tipo]
            const base = { ligado: saved?.ligado ?? def.padraoLigado ?? true, prazo: typeof saved?.prazo === "number" ? saved.prazo : (def.prazoPadrao ?? 0) }
            if(tipo==="marketing_queda")return [tipo,{...base,config:saved?.config??30}]
            return [tipo, tipo === WHATSAPP_COST_ALERT_TYPE ? { ...base, config: parseCostAlertConfig(saved?.config) } : base]
        }),
    ) as ResolvedAlertSettings
}

/** Configuração gravada (com padrões), sem considerar se as Visitas estão ligadas. */
export async function loadAlertSettings(companyId: string): Promise<ResolvedAlertSettings> {
    await dbConnect()
    return resolve((await AlertSettings.findOne({ companyId }).lean()) as IAlertSettings | null)
}

/** Configuração que o motor usa: Visita atrasada desligada quando a empresa não usa Visitas. */
export async function effectiveAlertSettings(companyId: string): Promise<{ settings: ResolvedAlertSettings; ciclo: VisitCycle }> {
    const [settings, visits] = await Promise.all([loadAlertSettings(companyId), getVisitSettings(companyId)])
    if (!visits.ativo) settings.visita_atrasada = { ...settings.visita_atrasada, ligado: false }
    return { settings, ciclo: visits.ciclo }
}

export async function getAlertSettings(companyId: string): Promise<AlertSettingsDto> {
    await dbConnect()
    const stored = (await AlertSettings.findOne({ companyId }).lean()) as IAlertSettings | null
    const settings = resolve(stored)
    const visits = await getVisitSettings(companyId)
    const tipos: AlertTypeSettingDto[] = ALERT_TYPES.map((tipo) => {
        const def = ALERT_TYPE_DEFS[tipo]
        const active = isActiveAlertType(tipo)
        const visitsOff = tipo === "visita_atrasada" && !visits.ativo
        return {
            tipo,...(tipo==="marketing_queda"?{volume:Number(settings[tipo].config)}:{}),
            label: def.label,
            descricao: def.descricao,
            grupo: def.grupo,
            unidade: def.unidade,
            unidadeLabel: def.unidade ? ALERT_UNIT_LABELS[def.unidade] : null,
            min: def.min,
            max: def.max,
            ligado: active ? settings[tipo].ligado : false,
            prazo: active ? settings[tipo].prazo : def.prazoPadrao,
            emDesenvolvimento: !active,
            disponivel: active && !visitsOff,
            aviso: !active ? (def.dependencia ?? null) : visitsOff ? VISITS_OFF_NOTICE : null,
            semPrazoProprio: def.unidade === null ? (def.semPrazo ?? NO_OWN_DEADLINE) : null,
            ...(tipo === WHATSAPP_COST_ALERT_TYPE ? { config: parseCostAlertConfig(settings.custo_whatsapp.config) } : {}),
        }
    })
    return { tipos, atualizadoEm: stored?.updatedAt ? new Date(stored.updatedAt).toISOString() : null }
}

/** Grava a configuração (auditada) e reavalia os alertas da empresa na hora. */
export async function saveAlertSettings(ctx: CompanyContext, input: AlertSettingsInput): Promise<AlertSettingsDto> {
    const before = await loadAlertSettings(ctx.companyId)
    const tipos = Object.fromEntries(
        ACTIVE_ALERT_TYPES.map((tipo) => {
            if (tipo !== WHATSAPP_COST_ALERT_TYPE){const item=input.tipos[tipo];if(!item)return [tipo,before[tipo]];return [tipo,{ligado:item.ligado,prazo:item.prazo,...(tipo==='marketing_queda'?{config:input.tipos.marketing_queda?.volume??before[tipo].config}:{})}]}
            // Custo do WhatsApp (ZC-45): ausente no corpo, mantém o gravado.
            const cost = input.tipos.custo_whatsapp ?? { ligado: before.custo_whatsapp.ligado, config: parseCostAlertConfig(before.custo_whatsapp.config) }
            return [tipo, { ligado: cost.ligado, prazo: 0, config: cost.config }]
        }),
    )
    const saved = (await AlertSettings.findOneAndUpdate(
        { companyId: ctx.companyId },
        { $set: { tipos, updatedBy: ctx.auth.userId, updatedAt: new Date() }, $setOnInsert: { companyId: new Types.ObjectId(ctx.companyId) } },
        { upsert: true, returnDocument: "after" },
    ).lean()) as IAlertSettings
    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: "ConfiguracaoAlertas",
        entidadeId: String(saved._id),
        acao: "ATUALIZAR",
        antes: before,
        depois: tipos,
    })
    const log = loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId })
    log.info({ tipos }, "[alerts] Configuração dos alertas atualizada")
    try {
        const { evaluateCompanyAlerts } = await import("./alert-engine")
        await evaluateCompanyAlerts(ctx.companyId)
    } catch (err) {
        // A rotina de 15 min termina a reavaliação ("em instantes").
        log.error({ err }, "[alerts] Falha ao reavaliar os alertas depois de salvar a configuração")
    }
    return getAlertSettings(ctx.companyId)
}
