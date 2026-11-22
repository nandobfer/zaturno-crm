import mongoose from "mongoose"
import { recordAudit } from "@/lib/audit/record"
import { Company } from "@/lib/db/models/Company"
import { PlatformPlans, PLATFORM_PLANS_ID } from "@/lib/db/models/PlatformPlans"
import { logger } from "@/lib/logger"
import { DEFAULT_PLAN_THRESHOLDS } from "@/features/plans/constants"
import { convertLegacyPlan, isLegacyPlan, pickLegacyDefault, type LegacyPlan } from "@/features/plans/utils/legacy"
import type { Migration } from "./index"

/**
 * Planos ligados às empresas (ZC-12). Roda UMA vez (marcador em `schema_migrations`):
 * 1. converte os planos do formato antigo: cada benefício numérico vira feature + valor tirado do texto (o rótulo
 *    continua); os de módulo (sempre ativos para todos) saem; texto sem feature sai e fica registrado (decisão do dono);
 *    o preço vira mensal e o anual ganha 10% de desconto;
 * 2. marca o Lua como plano padrão (sem ele, o ativo de menor preço) e grava os limiares 80/95;
 * 3. toda empresa sem plano passa a seguir o padrão, com o ciclo começando agora.
 * Só operações diretas nos modelos. Auditado (`PlanosPlataforma`).
 */

const MARKER = "plans-features-and-default"
const AUDIT_USER = "system-migration"

export interface PlansMigrationResult {
    converted: boolean
    companies: number
    removidos: string[]
}

export async function migratePlansToFeatures(now = new Date()): Promise<PlansMigrationResult> {
    const db = mongoose.connection.db
    const result: PlansMigrationResult = { converted: false, companies: 0, removidos: [] }
    if (!db) return result
    const markers = db.collection<{ _id: string; em: Date }>("schema_migrations")
    if (await markers.findOne({ _id: MARKER })) return result

    const doc = await db.collection<{ _id: string; planos?: unknown[]; version?: number; limiares?: unknown }>("platform_plans").findOne({ _id: PLATFORM_PLANS_ID })
    const raw = Array.isArray(doc?.planos) ? doc.planos : []
    let defaultId: string | null = null
    if (doc && raw.some(isLegacyPlan)) {
        const conversions = raw.map((plan) => convertLegacyPlan(plan as LegacyPlan))
        defaultId = pickLegacyDefault(conversions.map((item) => item.plan))
        const planos = conversions.map(({ plan }) => ({ ...plan, padrao: plan.id === defaultId, ativo: plan.id === defaultId ? true : plan.ativo }))
        const removidos = conversions.flatMap((item) => item.naoReconhecidos.map((text) => `${item.plan.nome}: ${text}`))
        const repetidos = conversions.flatMap((item) => item.repetidos.map((text) => `${item.plan.nome}: ${text}`))
        const update = await PlatformPlans.updateOne(
            { _id: PLATFORM_PLANS_ID, version: doc.version ?? 0 },
            { $set: { planos, limiares: { ...DEFAULT_PLAN_THRESHOLDS }, updatedBy: AUDIT_USER, updatedAt: now }, $inc: { version: 1 } },
        )
        if (update.modifiedCount > 0) {
            result.converted = true
            result.removidos = [...removidos, ...repetidos]
            await recordAudit({
                userId: AUDIT_USER,
                entidade: "PlanosPlataforma",
                entidadeId: PLATFORM_PLANS_ID,
                acao: "ATUALIZAR",
                antes: { planos: raw },
                depois: {
                    planos,
                    limiares: DEFAULT_PLAN_THRESHOLDS,
                    modulosRemovidos: conversions.flatMap((item) => item.modulosRemovidos.map((text) => `${item.plan.nome}: ${text}`)),
                    naoReconhecidos: removidos,
                    repetidos,
                },
            })
            if (result.removidos.length) logger.warn({ removidos: result.removidos }, "[migration] Benefícios sem feature removidos dos planos")
        }
    } else if (doc) {
        defaultId = (raw as Array<{ id?: string; padrao?: boolean }>).find((plan) => plan.padrao)?.id ?? null
    }

    const plano = { escolhidoId: null, cobranca: "mensal", vigenteId: defaultId, desde: now, descontinuado: null }
    const companies = await Company.updateMany({ plano: null }, { $set: { plano } })
    result.companies = companies.modifiedCount

    await markers.updateOne({ _id: MARKER }, { $setOnInsert: { em: now } }, { upsert: true })
    logger.info({ converted: result.converted, companies: result.companies, padrao: defaultId }, "[migration] Planos ligados às empresas")
    return result
}

export const plansFeaturesAndDefaultMigration: Migration = {
    name: MARKER,
    async run() {
        try {
            await migratePlansToFeatures()
        } catch (err) {
            logger.error({ err }, "[migration] Falha ao ligar os planos às empresas")
        }
    },
}
