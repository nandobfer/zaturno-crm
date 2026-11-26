import { Types } from "mongoose"
import { CampaignRecipient } from "@/lib/db/models/CampaignRecipient"
import { Client } from "@/lib/db/models/Client"
import { ClientPurchase } from "@/lib/db/models/ClientPurchase"
import type { BaseClient } from "../engine/classify-base"
import { windowStart, type CampaignResponses, type PurchaseRow } from "../engine/scoring"

/**
 * Leitura da base para classificar ou prever (SOMENTE servidor): clientes, compras da janela e
 * respostas a campanhas. Uma consulta por coleção, só os campos usados.
 */

export interface StoredClassification {
    classeId: string | null
    nota: number | null
    recompra: string
    proximaCompraEm: Date | null
    classeNotaMin: number
    sinais: Record<string, number> | null
}

export interface BaseData {
    clients: BaseClient[]
    stored: Map<string, StoredClassification | null>
    purchasesByClient: Map<string, PurchaseRow[]>
    responsesByClient: Map<string, CampaignResponses>
}

type ClientRow = {
    _id: Types.ObjectId
    ultimaCompraEm?: Date | null
    frequenciaCompra12mDias?: number | null
    frequenciaCompra24mDias?: number | null
    classificador?: { classeId?: Types.ObjectId | null; nota?: number | null; recompra?: string; proximaCompraEm?: Date | null; classeNotaMin?: number; sinais?: Record<string, number> | null } | null
}

export async function loadBaseData(companyId: string, janelaMeses: number, now: Date): Promise<BaseData> {
    const id = new Types.ObjectId(companyId)
    const since = windowStart(now, janelaMeses)
    const [clients, purchases, recipients] = await Promise.all([
        Client.find({ companyId: id })
            .select("_id ultimaCompraEm frequenciaCompra12mDias frequenciaCompra24mDias classificador")
            .lean() as Promise<ClientRow[]>,
        ClientPurchase.find({ companyId: id, data: { $gte: since } })
            .select("clientId data nota productId valor")
            .lean() as Promise<Array<{ clientId: Types.ObjectId; data: Date; nota?: string | null; productId?: Types.ObjectId | null; valor?: number }>>,
        CampaignRecipient.find({ companyId: id, enviadoEm: { $gte: since } })
            .select("clientId campaignId respondeuEm")
            .lean() as Promise<Array<{ clientId: Types.ObjectId; campaignId: Types.ObjectId; respondeuEm?: Date | null }>>,
    ])
    const purchasesByClient = new Map<string, PurchaseRow[]>()
    for (const row of purchases) {
        const key = String(row.clientId)
        const list = purchasesByClient.get(key) ?? []
        list.push({ data: row.data, nota: row.nota ?? null, productId: row.productId ? String(row.productId) : null, valor: row.valor ?? 0 })
        purchasesByClient.set(key, list)
    }
    const received = new Map<string, Set<string>>()
    const answered = new Map<string, Set<string>>()
    for (const row of recipients) {
        const key = String(row.clientId)
        received.set(key, (received.get(key) ?? new Set()).add(String(row.campaignId)))
        if (row.respondeuEm) answered.set(key, (answered.get(key) ?? new Set()).add(String(row.campaignId)))
    }
    const responsesByClient = new Map([...received].map(([key, campaigns]) => [key, { recebidas: campaigns.size, respondidas: answered.get(key)?.size ?? 0 }]))
    return {
        clients: clients.map((client) => ({
            id: String(client._id),
            ultimaCompraEm: client.ultimaCompraEm ?? null,
            frequencia12m: client.frequenciaCompra12mDias ?? null,
            frequencia24m: client.frequenciaCompra24mDias ?? null,
        })),
        stored: new Map(
            clients.map((client) => [
                String(client._id),
                client.classificador
                    ? {
                          classeId: client.classificador.classeId ? String(client.classificador.classeId) : null,
                          nota: client.classificador.nota ?? null,
                          recompra: client.classificador.recompra ?? "sem_ciclo",
                          proximaCompraEm: client.classificador.proximaCompraEm ?? null,
                          classeNotaMin: client.classificador.classeNotaMin ?? -1,
                          sinais: client.classificador.sinais ?? null,
                      }
                    : null,
            ]),
        ),
        purchasesByClient,
        responsesByClient,
    }
}
