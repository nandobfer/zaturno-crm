import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Client } from "@/lib/db/models/Client"
import { Company } from "@/lib/db/models/Company"
import { ClassificadorClassChange } from "@/lib/db/models/ClassificadorClassChange"
import { ClassificadorSettings } from "@/lib/db/models/ClassificadorSettings"
import { runAfterResponse } from "@/lib/after-response"
import { loggerFor } from "@/lib/logger"
import { CLASSIFICATION_STALE_MS, CLASSIFICADOR_CLASSIFIED_EVENT, CLASSIFICADOR_SETTINGS_EVENT, NO_CLASS_LABEL } from "../constants"
import { classifyBase, type ClientClassification } from "../engine/classify-base"
import { loadBaseData, type StoredClassification } from "./base-data"
import { loadCatalogFamilies, publishClassificadorEvent } from "./catalog"
import { loadClassificador, validClasses } from "./settings-store"
import { isClassificadorGlobalOn } from "./global-switch"

/**
 * Classificação da base (SOMENTE servidor). Roda todo dia pela rotina dos Crons (depois da
 * sincronização do histórico de compras) e ao ligar/salvar a configuração (`requestClassification`,
 * depois da resposta). Uma por empresa por vez (trava em `execucao`). Grava só o que mudou e registra
 * a mudança de classe — exceto na primeira classificação depois de ligar pela primeira vez.
 */

const BULK_CHUNK = 1000

const sameDate = (a: Date | null | undefined, b: Date | null) => (a ? new Date(a).getTime() : null) === (b ? b.getTime() : null)

function changed(stored: StoredClassification | null, next: ClientClassification): boolean {
    if (!stored) return true
    return (
        stored.classeId !== next.classeId ||
        stored.nota !== next.nota ||
        stored.recompra !== next.recompra ||
        stored.classeNotaMin !== next.classeNotaMin ||
        !sameDate(stored.proximaCompraEm, next.proximaCompraEm) ||
        JSON.stringify(stored.sinais ?? null) !== JSON.stringify(next.sinais ?? null)
    )
}

type ClassChangeNotice = { deId: Types.ObjectId | null; deNome: string; deCor: string; em: Date }

/**
 * `$set` da classificação de um cliente. Sem classificação anterior (`classificador` nulo — o padrão do
 * modelo nos clientes criados pelo cadastro, planilha ou API — ou ausente) grava o objeto
 * inteiro: o MongoDB não cria `classificador.x` dentro de um `null` ("Cannot create field … in element
 * {classificador: null}"). Com classificação anterior, grava campo a campo e preserva a `mudanca`, salvo
 * quando a classe mudou (`mudanca` informada).
 */
export function classificationUpdate(stored: StoredClassification | null, next: ClientClassification, now: Date, mudanca?: ClassChangeNotice): Record<string, unknown> {
    const fields = {
        nota: next.nota,
        sinais: next.sinais,
        classeId: next.classeId ? new Types.ObjectId(next.classeId) : null,
        classeNotaMin: next.classeNotaMin,
        recompra: next.recompra,
        proximaCompraEm: next.proximaCompraEm,
        classificadoEm: now,
    }
    if (!stored) return { classificador: { ...fields, mudanca: mudanca ?? null } }
    const $set: Record<string, unknown> = Object.fromEntries(Object.entries(fields).map(([key, value]) => [`classificador.${key}`, value]))
    if (mudanca) $set["classificador.mudanca"] = mudanca
    return $set
}

/** Trava a execução: só uma por empresa (execução parada há mais de 30 min é considerada abandonada). */
async function acquire(companyId: Types.ObjectId, now: Date): Promise<boolean> {
    const stale = new Date(now.getTime() - CLASSIFICATION_STALE_MS)
    const locked = await ClassificadorSettings.findOneAndUpdate(
        { companyId, $or: [{ "execucao.status": { $ne: "rodando" } }, { "execucao.iniciadaEm": { $lt: stale } }] },
        { $set: { "execucao.status": "rodando", "execucao.pendente": false, "execucao.iniciadaEm": now, "execucao.falha": null } },
        { returnDocument: "after" },
    ).lean()
    return Boolean(locked)
}

export interface ClassifyResult {
    clientes: number
    atualizados: number
    mudancas: number
}

/**
 * Classifica a empresa. Pedido feito durante uma execução (`pendente`) roda logo depois dela, com a
 * configuração nova. Execução já em andamento → `null` (ela atende o pedido ao terminar).
 */
export async function classifyCompany(companyId: string, now: Date = new Date()): Promise<ClassifyResult | null> {
    let result = await classifyOnce(companyId, now)
    for (let round = 0; result && round < 3; round += 1) {
        const doc = (await ClassificadorSettings.findOne({ companyId: new Types.ObjectId(companyId) }).select("execucao").lean()) as { execucao?: { pendente?: boolean } } | null
        if (!doc?.execucao?.pendente) break
        result = (await classifyOnce(companyId, new Date())) ?? result
    }
    return result
}

async function classifyOnce(companyId: string, now: Date): Promise<ClassifyResult | null> {
    await dbConnect()
    const id = new Types.ObjectId(companyId)
    const settings = await loadClassificador(companyId)
    if (!settings.ativo || !validClasses(settings.classes)) {
        await ClassificadorSettings.updateOne({ companyId: id }, { $set: { "execucao.pendente": false } })
        return null
    }
    if (!(await acquire(id, now))) return null
    const log = loggerFor({ companyId })
    try {
        const [base, catalog] = await Promise.all([loadBaseData(companyId, settings.janelaMeses, now), loadCatalogFamilies(companyId)])
        const result = classifyBase({
            clients: base.clients,
            purchasesByClient: base.purchasesByClient,
            responsesByClient: base.responsesByClient,
            familyOf: catalog.familyOf,
            inCatalog: (productId) => catalog.names.has(productId),
            config: settings,
            now,
        })
        const first = !settings.primeiraClassificacaoEm
        const classById = new Map(settings.classes.map((item) => [item.id, item]))
        const ops: object[] = []
        const changes: object[] = []
        for (const client of base.clients) {
            const next = result.get(client.id)!
            const stored = base.stored.get(client.id) ?? null
            if (!changed(stored, next)) continue
            const classChanged = Boolean(stored) && stored!.classeId !== next.classeId
            const before = stored?.classeId ? classById.get(stored.classeId) : null
            const after = next.classeId ? classById.get(next.classeId) : null
            // Classe excluída: o nome e a cor ficam como "Sem classe" no aviso "Era … até …".
            const mudanca = classChanged && !first ? { deId: before ? new Types.ObjectId(before.id) : null, deNome: before?.nome ?? NO_CLASS_LABEL, deCor: before?.cor ?? "cinza", em: now } : undefined
            const $set = classificationUpdate(stored, next, now, mudanca)
            if (mudanca) {
                changes.push({
                    companyId: id,
                    clientId: new Types.ObjectId(client.id),
                    em: now,
                    de: before ? { id: new Types.ObjectId(before.id), nome: before.nome, cor: before.cor } : null,
                    para: after ? { id: new Types.ObjectId(after.id), nome: after.nome, cor: after.cor } : null,
                })
            }
            ops.push({ updateOne: { filter: { _id: new Types.ObjectId(client.id), companyId: id }, update: { $set } } })
        }
        for (let index = 0; index < ops.length; index += BULK_CHUNK) await Client.bulkWrite(ops.slice(index, index + BULK_CHUNK) as never, { ordered: false })
        for (let index = 0; index < changes.length; index += BULK_CHUNK) await ClassificadorClassChange.insertMany(changes.slice(index, index + BULK_CHUNK), { ordered: false })
        await ClassificadorSettings.updateOne(
            { companyId: id },
            { $set: { "execucao.status": "ociosa", "execucao.concluidaEm": new Date(), classificadoEm: now, ...(first ? { primeiraClassificacaoEm: now } : {}) } },
        )
        log.info({ clientes: base.clients.length, atualizados: ops.length, mudancas: changes.length }, "[classificador] Base classificada")
        await publishClassificadorEvent(companyId, CLASSIFICADOR_CLASSIFIED_EVENT, { classificadoEm: now.toISOString() })
        return { clientes: base.clients.length, atualizados: ops.length, mudancas: changes.length }
    } catch (error) {
        const falha = error instanceof Error ? error.message : String(error)
        await ClassificadorSettings.updateOne({ companyId: id }, { $set: { "execucao.status": "ociosa", "execucao.falha": falha, "execucao.concluidaEm": new Date() } })
        log.error({ err: error }, "[classificador] Falha ao classificar a base")
        await publishClassificadorEvent(companyId, CLASSIFICADOR_SETTINGS_EVENT, {})
        throw error
    }
}

/**
 * Pede a reclassificação (ligar ou salvar): marca "pendente" na hora (a tela já mostra o aviso) e
 * classifica depois da resposta — igual na Vercel e no Docker.
 */
export async function requestClassification(companyId: string, options: { before?: () => Promise<unknown> } = {}): Promise<void> {
    await ClassificadorSettings.updateOne({ companyId: new Types.ObjectId(companyId) }, { $set: { "execucao.pendente": true } })
    runAfterResponse("classificador-classificar", async () => {
        await options.before?.()
        await classifyCompany(companyId)
        await publishClassificadorEvent(companyId, CLASSIFICADOR_SETTINGS_EVENT, {})
    })
}

/** Rotina diária dos Crons: classifica as empresas ativas com o Classificador ligado. */
export async function classifyAllCompanies(now: Date = new Date()): Promise<string> {
    if (!(await isClassificadorGlobalOn())) return "Agente Classificador desligado em Integrações › Inteligência artificial"
    await dbConnect()
    const enabled = (await ClassificadorSettings.find({ ativo: true }).select("companyId").lean()) as Array<{ companyId: Types.ObjectId }>
    if (enabled.length === 0) return "Nenhuma empresa com o Agente Classificador ligado"
    const names = new Map(
        ((await Company.find({ _id: { $in: enabled.map((item) => item.companyId) }, ativa: true }).select("_id nome").lean()) as Array<{ _id: Types.ObjectId; nome: string }>).map((company) => [String(company._id), company.nome]),
    )
    const lines: string[] = []
    const failures: string[] = []
    for (const item of enabled) {
        const companyId = String(item.companyId)
        const nome = names.get(companyId)
        if (!nome) continue
        try {
            const result = await classifyCompany(companyId, now)
            lines.push(result ? `${nome}: ${result.clientes} cliente(s), ${result.atualizados} atualizado(s), ${result.mudancas} mudança(s) de classe` : `${nome}: classificação já em andamento`)
        } catch (error) {
            failures.push(`${nome}: ${error instanceof Error ? error.message : String(error)}`)
        }
    }
    if (failures.length) throw new Error(`Falha em ${failures.length} empresa(s): ${failures.join(" · ")}${lines.length ? ` | OK: ${lines.join(" · ")}` : ""}`)
    return lines.join(" · ") || "Nenhuma empresa ativa com o Agente Classificador ligado"
}
