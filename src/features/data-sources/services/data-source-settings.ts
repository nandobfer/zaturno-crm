import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Client } from "@/lib/db/models/Client"
import { DataSource } from "@/lib/db/models/DataSource"
import { Offer } from "@/lib/db/models/Offer"
import { Product } from "@/lib/db/models/Product"
import { PurchaseHistory } from "@/lib/db/models/PurchaseHistory"
import { StockBalance } from "@/lib/db/models/StockBalance"
import { recordAudit } from "@/lib/audit/record"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { loggerFor } from "@/lib/logger"
import { publishCompanyEvent } from "@/lib/pusher/channels"
import { CONNECTORS, DATA_ENTITIES, DATA_SOURCES_EVENT, type DataEntity } from "../constants"
import type { DataSourceSettingsDto, EntitySourceDto, SourceChoice, SourceOptionDto } from "../types"
import { ensureSource, getSyncState, type SourceRef } from "./data-source-service"

/**
 * Aba "Fontes de dados" das Configurações da empresa (ADR 0001, fase 2): de onde vem cada entidade e
 * troca da fonte dona. Regionais e filiais não aparecem: são do cadastro da Administração (decisão de
 * 16/10/2026).
 */

const ENTITY_LABELS: Record<DataEntity, string> = { clientes: "Clientes", produtos: "Produtos", ofertas: "Ofertas", estoque: "Estoque", historicoCompras: "Histórico de compras" }
const MANUAL_LABEL = "Cadastro e planilha"
/** Estoque sem fonte = a empresa não usa estoque (issue #116): nada de estoque aparece. */
export const NO_STOCK_LABEL = "Não usar estoque"
/** Histórico de compras sem fonte (issue #125): filtro de compra e Demanda prevista ficam indisponíveis. */
export const NO_PURCHASES_LABEL = "Não usar histórico de compras"

/** Opções de fonte de cada entidade. */
function optionsFor(entidade: DataEntity): SourceOptionDto[] {
    const api: SourceOptionDto = { valor: "api", rotulo: CONNECTORS.api.nome, disponivel: true, motivo: null }
    const planilha: SourceOptionDto = { valor: "planilha", rotulo: CONNECTORS.planilha.nome, disponivel: true, motivo: null }
    if (entidade === "historicoCompras") return [{ valor: "manual", rotulo: NO_PURCHASES_LABEL, disponivel: true, motivo: null }, planilha, api]
    if (entidade === "estoque") return [{ valor: "manual", rotulo: NO_STOCK_LABEL, disponivel: true, motivo: null }, planilha, api]
    return [{ valor: "manual", rotulo: MANUAL_LABEL, disponivel: true, motivo: null }, api]
}

async function countEntity(companyId: string, entidade: DataEntity, fonteId: string | null): Promise<[number, number]> {
    const fromSource = fonteId ? { "externo.fonteId": new Types.ObjectId(fonteId) } : null
    switch (entidade) {
        case "clientes":
            return Promise.all([Client.countDocuments({ companyId }), fromSource ? Client.countDocuments({ companyId, ...fromSource }) : 0])
        case "produtos":
            return [await Product.countDocuments({ companyId }), 0]
        case "ofertas":
            return [await Offer.countDocuments({ companyId }), 0]
        case "estoque":
            return [await StockBalance.countDocuments({ companyId }), 0]
        case "historicoCompras": {
            // Só o que vale: a fonte dona.
            if (!fonteId) return [0, 0]
            const total = await PurchaseHistory.countDocuments({ companyId, fonteId: new Types.ObjectId(fonteId) })
            return [total, 0]
        }
    }
}

export async function getDataSourceSettings(ctx: CompanyContext): Promise<DataSourceSettingsDto> {
    await dbConnect()
    const sources = await DataSource.find({ companyId: ctx.companyId, ativo: true }).lean()
    const entidades: EntitySourceDto[] = await Promise.all(
        DATA_ENTITIES.map(async (entidade) => {
            const source = sources.find((item) => item.entidades.includes(entidade)) ?? null
            const fonteId = source ? String(source._id) : null
            const [[total, daFonte], sync] = await Promise.all([countEntity(ctx.companyId, entidade, fonteId), fonteId ? getSyncState(fonteId, entidade) : null])
            return {
                entidade,
                rotulo: ENTITY_LABELS[entidade],
                fonte: source ? { id: String(source._id), nome: source.nome, conector: source.conector as SourceRef["conector"] } : null,
                total,
                daFonte,
                sincronizadoEm: sync?.sincronizadoEm ? new Date(sync.sincronizadoEm).toISOString() : null,
                falha: sync?.falha ? { em: new Date(sync.falha.em).toISOString(), erro: sync.falha.erro } : null,
                opcoes: optionsFor(entidade),
            }
        }),
    )
    return { entidades }
}

/**
 * Troca a fonte dona da entidade. Os registros que vieram da fonte anterior ficam no CRM e passam a
 * ser editáveis (o vínculo `externo` fica, mas só a fonte dona trava campos).
 */
export async function setEntitySource(ctx: CompanyContext, entidade: DataEntity, valor: SourceChoice): Promise<DataSourceSettingsDto> {
    await dbConnect()
    const option = optionsFor(entidade).find((item) => item.valor === valor)
    if (!option?.disponivel) throw new DomainError(422, option?.motivo ?? "Fonte inválida para esta entidade", "SOURCE_UNAVAILABLE")

    const before = await DataSource.findOne({ companyId: ctx.companyId, entidades: entidade }).select("conector").lean()
    const antes = before?.conector ?? "manual"
    if (antes !== valor) {
        await DataSource.updateMany({ companyId: ctx.companyId }, { $pull: { entidades: entidade } })
        if (valor !== "manual") {
            const source = await ensureSource(ctx.companyId, valor, [], { userId: ctx.auth.userId, authId: ctx.auth.authId })
            await DataSource.updateOne({ _id: source.id }, { $addToSet: { entidades: entidade }, $set: { ativo: true } })
        }
        await recordAudit({
            companyId: ctx.companyId,
            userId: ctx.auth.userId,
            authId: ctx.auth.authId,
            entidade: "FonteDeDados",
            entidadeId: entidade,
            acao: "ATUALIZAR",
            antes: { [entidade]: antes },
            depois: { [entidade]: valor },
        })
        loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ entidade, antes, depois: valor }, "[fontes] Fonte da entidade alterada")
        await publishCompanyEvent({ companyId: ctx.companyId, filialId: null, event: DATA_SOURCES_EVENT, payload: { entidade } })
    }
    return getDataSourceSettings(ctx)
}
