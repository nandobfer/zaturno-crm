import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Branch } from "@/lib/db/models/Branch"
import { Company } from "@/lib/db/models/Company"
import { recordAudit } from "@/lib/audit/record"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { loggerFor } from "@/lib/logger"
import { publishCompanyEvent } from "@/lib/pusher/channels"
import { DEFAULT_PURCHASE_WINDOW, PURCHASE_STATUS_EVENT, hasRiskBand, purchaseStatus, purchaseStatusCondition, type PurchaseStatus, type PurchaseWindow } from "../constants"
import type { PurchaseWindowUpdate } from "../schemas"
import type { ClientPurchaseStatusDto, PurchaseStatusSettingsDto } from "../types"

/**
 * Situação de compra (issue #4): regra da empresa (ou o padrão 6/12) e, por cima, a das filiais com regra
 * própria. Nada é gravado no cliente: a situação sai da última compra e da regra no momento da consulta.
 */
export interface PurchaseRules {
    empresa: PurchaseWindow
    /** Só as filiais com regra própria: `filialId` → nome e regra. */
    filiais: Map<string, { nome: string; regra: PurchaseWindow }>
}

const toWindow = (value: { ativoMeses: number; inativoMeses: number } | null | undefined): PurchaseWindow | null =>
    value ? { ativoMeses: value.ativoMeses, inativoMeses: value.inativoMeses } : null

/** Alguma regra (empresa ou filial) usa a faixa "Em risco"? Sem nenhuma, a opção some do filtro da lista. */
export const usesRiskBand = (rules: PurchaseRules) => hasRiskBand(rules.empresa) || [...rules.filiais.values()].some((filial) => hasRiskBand(filial.regra))

export async function getPurchaseRules(companyId: string): Promise<PurchaseRules> {
    await dbConnect()
    const [company, branches] = await Promise.all([
        Company.findById(companyId).select("situacaoCompra").lean(),
        Branch.find({ companyId, situacaoCompra: { $ne: null } }).select("_id nome situacaoCompra").lean(),
    ])
    return {
        empresa: toWindow(company?.situacaoCompra) ?? DEFAULT_PURCHASE_WINDOW,
        filiais: new Map(branches.map((branch) => [String(branch._id), { nome: branch.nome, regra: toWindow(branch.situacaoCompra)! }])),
    }
}

export function clientPurchaseStatus(rules: PurchaseRules, filialId: unknown, ultimaCompraEm: Date | string | null | undefined, now: Date = new Date()): ClientPurchaseStatusDto {
    const own = filialId ? rules.filiais.get(String(filialId)) : undefined
    const regra = own?.regra ?? rules.empresa
    return { status: purchaseStatus(ultimaCompraEm, regra, now), ...regra, filial: own?.nome ?? null }
}

/** Filtro da lista: cada filial com regra própria avaliada pela dela; as demais (e cliente sem filial) pela da empresa. */
export function purchaseStatusFilter(rules: PurchaseRules, statuses: readonly PurchaseStatus[], now: Date = new Date()): Record<string, unknown> {
    const byWindow = (regra: PurchaseWindow) => ({ $or: statuses.map((status) => ({ ultimaCompraEm: purchaseStatusCondition(status, regra, now) })) })
    const own = [...rules.filiais.entries()]
    if (own.length === 0) return byWindow(rules.empresa)
    return {
        $or: [
            { filialId: { $nin: own.map(([id]) => new Types.ObjectId(id)) }, ...byWindow(rules.empresa) },
            ...own.map(([id, { regra }]) => ({ filialId: new Types.ObjectId(id), ...byWindow(regra) })),
        ],
    }
}

export async function getPurchaseStatusSettings(ctx: CompanyContext): Promise<PurchaseStatusSettingsDto> {
    await dbConnect()
    const [company, branches] = await Promise.all([
        Company.findById(ctx.companyId).select("situacaoCompra").lean(),
        Branch.find({ companyId: ctx.companyId, ativa: true }).sort({ codigo: 1 }).select("_id codigo nome situacaoCompra").lean(),
    ])
    return {
        padrao: DEFAULT_PURCHASE_WINDOW,
        empresa: toWindow(company?.situacaoCompra) ?? DEFAULT_PURCHASE_WINDOW,
        filiais: branches.map((branch) => ({ id: String(branch._id), codigo: branch.codigo, nome: branch.nome, regra: toWindow(branch.situacaoCompra) })),
    }
}

/** Grava a regra da empresa (`filialId` nulo) ou de uma filial; `regra` nula volta ao padrão / à regra da empresa. */
export async function updatePurchaseWindow(ctx: CompanyContext, input: PurchaseWindowUpdate): Promise<PurchaseStatusSettingsDto> {
    await dbConnect()
    const target = input.filialId
        ? await Branch.findOne({ _id: new Types.ObjectId(input.filialId), companyId: ctx.companyId }).select("_id situacaoCompra").lean()
        : await Company.findById(ctx.companyId).select("_id situacaoCompra").lean()
    if (!target) throw new DomainError(404, "Filial não encontrada", "BRANCH_NOT_FOUND")
    const antes = toWindow(target.situacaoCompra)
    const depois = input.regra
    const update = { $set: { situacaoCompra: depois } }
    if (input.filialId) await Branch.updateOne({ _id: target._id, companyId: ctx.companyId }, update)
    else await Company.updateOne({ _id: target._id }, update)

    const entidade = input.filialId ? "Filial" : "Empresa"
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade, entidadeId: String(target._id), acao: "ATUALIZAR", antes: { situacaoCompra: antes }, depois: { situacaoCompra: depois } })
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ filialId: input.filialId, antes, depois }, "[clients] Regra da situação de compra atualizada")
    await publishCompanyEvent({ companyId: ctx.companyId, filialId: null, event: PURCHASE_STATUS_EVENT, payload: { filialId: input.filialId } })
    return getPurchaseStatusSettings(ctx)
}
