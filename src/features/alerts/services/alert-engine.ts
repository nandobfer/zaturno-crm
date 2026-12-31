import { Types, type AnyBulkWriteOperation } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Alert, type IAlert } from "@/lib/db/models/Alert"
import { AlertSettings } from "@/lib/db/models/AlertSettings"
import { logger } from "@/lib/logger"
import { companyBranchChannel, publishCompanyEvent, userChannel } from "@/lib/pusher/channels"
import { ALERTS_CHANGED_EVENT, ALERT_BAND_ORDER, ALERT_TYPE_DEFS, ROUTINE_ACTOR, ACTIVE_ALERT_TYPES, type ActiveAlertType } from "../constants"
import { overdueTasks, unansweredProposals } from "../rules/task-proposal-rules"
import { leadsWithoutNextAction, stalledLeads, unassignedLeads } from "../rules/lead-rules"
import { overdueVisits } from "../rules/visit-rule"
import { whatsappCostAlerts } from "../rules/whatsapp-cost-rule"
import { RULE_LIMIT, type AlertOccurrence, type AlertRule } from "../rules/types"
import { effectiveAlertSettings, loadAlertSettings } from "./alert-settings-service"

/**
 * Motor da central de alertas (#166). Para cada tipo ligado, a regra devolve as ocorrências atuais e o
 * reconciliador compara com os alertas gravados:
 * - ocorrência nova → alerta novo ("Alerta criado");
 * - alerta aberto → acompanha o registro (responsável, filial, texto);
 * - alerta que fechou sozinho → reabre ("Alerta reaberto");
 * - resolvido ou ignorado → não volta para a mesma ocorrência;
 * - alerta aberto sem ocorrência (ou tipo desligado) → "Fechou sozinho".
 * Os tipos abertos por evento (`EVENT_ALERT_TYPES`, ex.: "Troca de dono pela venda") ficam fora: não têm regra e
 * nunca fecham sozinhos.
 */

import {marketingRule} from "../rules/marketing"
export const ALERT_RULES: Record<ActiveAlertType, AlertRule> = {
    atividade_vencida: overdueTasks,
    lead_sem_responsavel: unassignedLeads,
    proposta_sem_resposta: unansweredProposals,
    lead_parado: stalledLeads,
    visita_atrasada: overdueVisits,
    sem_proxima_acao: leadsWithoutNextAction,
    marketing_falhas:marketingRule("marketing_falhas"),marketing_queda:marketingRule("marketing_queda"),marketing_credencial:marketingRule("marketing_credencial"),
    custo_whatsapp: whatsappCostAlerts,
}

export interface ReconcileResult {
    criados: number
    reabertos: number
    atualizados: number
    fechados: number
    /** Filiais e responsáveis (antigos e novos) tocados, para o tempo real. */
    filiais: Set<string>
    usuarios: Set<string>
}

const emptyResult = (): ReconcileResult => ({ criados: 0, reabertos: 0, atualizados: 0, fechados: 0, filiais: new Set(), usuarios: new Set() })

const oid = (id: string | null) => (id ? new Types.ObjectId(id) : null)
const str = (value: Types.ObjectId | null | undefined) => (value ? String(value) : null)
const routineEntry = (tipo: "criado" | "reaberto" | "fechou_sozinho", em: Date) => ({ tipo, em, porId: null, porNome: ROUTINE_ACTOR })

function touch(result: ReconcileResult, ...alerts: Array<{ filialId: string | null; responsavelId: string | null }>) {
    for (const alert of alerts) {
        if (alert.filialId) result.filiais.add(alert.filialId)
        if (alert.responsavelId) result.usuarios.add(alert.responsavelId)
    }
}

function liveFields(occurrence: AlertOccurrence) {
    return {
        responsavelId: oid(occurrence.responsavelId),
        filialId: oid(occurrence.filialId),
        titulo: occurrence.titulo,
        porque: occurrence.porque,
        problemaDesde: occurrence.problemaDesde,
    }
}

type StoredAlert = Pick<IAlert, "_id" | "chave" | "status" | "responsavelId" | "filialId" | "titulo" | "porque" | "problemaDesde">

const changed = (alert: StoredAlert, occurrence: AlertOccurrence) =>
    str(alert.responsavelId) !== occurrence.responsavelId ||
    str(alert.filialId) !== occurrence.filialId ||
    alert.titulo !== occurrence.titulo ||
    alert.porque !== occurrence.porque ||
    new Date(alert.problemaDesde).getTime() !== occurrence.problemaDesde.getTime()

/** Reconcilia um tipo. `occurrences = null` = tipo desligado (fecha os abertos). */
export async function reconcileAlerts(companyId: string, tipo: ActiveAlertType, occurrences: AlertOccurrence[] | null, now: Date = new Date()): Promise<ReconcileResult> {
    const result = emptyResult()
    const company = new Types.ObjectId(companyId)
    const current = new Map((occurrences ?? []).map((occurrence) => [occurrence.chave, occurrence]))
    const keys = [...current.keys()]
    const select = { chave: 1, status: 1, responsavelId: 1, filialId: 1, titulo: 1, porque: 1, problemaDesde: 1 }
    const [existing, stale] = await Promise.all([
        keys.length ? (Alert.find({ companyId: company, tipo, chave: { $in: keys } }).select(select).lean() as Promise<StoredAlert[]>) : Promise.resolve([] as StoredAlert[]),
        // Regra no teto (`RULE_LIMIT`): a lista pode estar incompleta, então nada fecha por ausência nesta rodada.
        occurrences && occurrences.length >= RULE_LIMIT
            ? Promise.resolve([] as StoredAlert[])
            : (Alert.find({ companyId: company, tipo, status: "aberto", ...(keys.length ? { chave: { $nin: keys } } : {}) })
                  .select(select)
                  .lean() as Promise<StoredAlert[]>),
    ])
    const byKey = new Map(existing.map((alert) => [alert.chave, alert]))
    const ops: AnyBulkWriteOperation<IAlert>[] = []
    const def = ALERT_TYPE_DEFS[tipo]

    for (const occurrence of current.values()) {
        const alert = byKey.get(occurrence.chave)
        if (!alert) {
            ops.push({
                updateOne: {
                    filter: { companyId: company, tipo, chave: occurrence.chave },
                    update: {
                        $setOnInsert: {
                            companyId: company,
                            tipo,
                            chave: occurrence.chave,
                            status: "aberto",
                            faixa: occurrence.faixa ?? def.faixa,
                            faixaOrdem: ALERT_BAND_ORDER[occurrence.faixa ?? def.faixa],
                            ref: { tipo: occurrence.ref.tipo, id: new Types.ObjectId(occurrence.ref.id), clientId: oid(occurrence.ref.clientId), leadId: oid(occurrence.ref.leadId) },
                            ...liveFields(occurrence),
                            abertoEm: now,
                            fechadoEm: null,
                            fechamento: null,
                            historico: [routineEntry("criado", now)],
                            createdAt: now,
                            updatedAt: now,
                        },
                    },
                    upsert: true,
                },
            })
            result.criados += 1
            touch(result, occurrence)
        } else if (alert.status === "fechou_sozinho") {
            ops.push({
                updateOne: {
                    filter: { _id: alert._id, status: "fechou_sozinho" },
                    update: { $set: { status: "aberto", fechadoEm: null, fechamento: null, ...liveFields(occurrence), updatedAt: now }, $push: { historico: routineEntry("reaberto", now) } },
                },
            })
            result.reabertos += 1
            touch(result, occurrence, { filialId: str(alert.filialId), responsavelId: str(alert.responsavelId) })
        } else if (alert.status === "aberto" && changed(alert, occurrence)) {
            ops.push({ updateOne: { filter: { _id: alert._id, status: "aberto" }, update: { $set: { ...liveFields(occurrence), updatedAt: now } } } })
            result.atualizados += 1
            touch(result, occurrence, { filialId: str(alert.filialId), responsavelId: str(alert.responsavelId) })
        }
        // Resolvido ou ignorado: a mesma ocorrência não volta.
    }

    for (const alert of stale) {
        ops.push({
            updateOne: {
                filter: { _id: alert._id, status: "aberto" },
                update: { $set: { status: "fechou_sozinho", fechadoEm: now, updatedAt: now }, $push: { historico: routineEntry("fechou_sozinho", now) } },
            },
        })
        result.fechados += 1
        touch(result, { filialId: str(alert.filialId), responsavelId: str(alert.responsavelId) })
    }

    if (ops.length) {
        try {
            await Alert.bulkWrite(ops, { ordered: false })
        } catch (err) {
            // Outra avaliação (rotina × "Salvar alertas") já criou o mesmo alerta: chave duplicada é sucesso.
            if (!isDuplicateKeyOnly(err)) throw err
        }
    }
    return result
}

function isDuplicateKeyOnly(err: unknown): boolean {
    const error = err as { code?: number; writeErrors?: Array<{ code?: number }> } | null
    if (!error) return false
    if (error.writeErrors?.length) return error.writeErrors.every((item) => item.code === 11000)
    return error.code === 11000
}

/** Avisa as telas abertas (sino, menu e tela Alertas) que os alertas mudaram. Payload mínimo. */
export async function publishAlertsChanged(companyId: string, filiais: Iterable<string>, usuarios: Iterable<string>): Promise<void> {
    await publishCompanyEvent({
        companyId,
        filialId: null,
        event: ALERTS_CHANGED_EVENT,
        payload: {},
        extraChannels: [...[...filiais].map((filialId) => companyBranchChannel(companyId, filialId)), ...[...usuarios].map((userId) => userChannel(userId))],
    })
}

/**
 * Avalia só um tipo na hora (ex.: custo do WhatsApp ao salvar um limite, ZC-45). Nunca lança: a rotina de 15 min
 * termina a avaliação se falhar.
 */
export async function evaluateAlertType(companyId: string, tipo: ActiveAlertType, now: Date = new Date()): Promise<void> {
    try {
        await dbConnect()
        const { settings, ciclo } = await effectiveAlertSettings(companyId)
        const setting = settings[tipo]
        const occurrences = setting.ligado ? await ALERT_RULES[tipo]({ companyId, prazo: setting.prazo, now, ciclo, config: setting.config }) : null
        const result = await reconcileAlerts(companyId, tipo, occurrences, now)
        if (result.criados + result.reabertos + result.atualizados + result.fechados > 0) await publishAlertsChanged(companyId, result.filiais, result.usuarios)
    } catch (err) {
        logger.error({ err, companyId, tipo }, "[alerts] Falha ao avaliar o tipo de alerta na hora")
    }
}

/** Avalia todos os tipos de uma empresa (rotina e "Salvar alertas"). */
export async function evaluateCompanyAlerts(companyId: string, now: Date = new Date()): Promise<ReconcileResult> {
    await dbConnect()
    const { settings, ciclo } = await effectiveAlertSettings(companyId)
    const total = emptyResult()
    for (const tipo of ACTIVE_ALERT_TYPES) {
        const setting = settings[tipo]
        try {
            let occurrences = setting.ligado ? await ALERT_RULES[tipo]({ companyId, prazo: setting.prazo, now, ciclo, config: setting.config }) : null
            // Desligado enquanto a regra rodava ("Salvar alertas" ao mesmo tempo): não reabre o que a outra avaliação fechou.
            if (occurrences && !(await loadAlertSettings(companyId))[tipo].ligado) occurrences = null
            const result = await reconcileAlerts(companyId, tipo, occurrences, now)
            total.criados += result.criados
            total.reabertos += result.reabertos
            total.atualizados += result.atualizados
            total.fechados += result.fechados
            result.filiais.forEach((id) => total.filiais.add(id))
            result.usuarios.forEach((id) => total.usuarios.add(id))
        } catch (err) {
            // Um tipo com erro não impede os outros.
            logger.error({ err, companyId, tipo }, "[alerts] Falha ao avaliar o tipo de alerta")
        }
    }
    await AlertSettings.updateOne({ companyId }, { $set: { avaliadoEm: now }, $setOnInsert: { tipos: {} } }, { upsert: true })
    if (total.criados + total.reabertos + total.atualizados + total.fechados > 0) {
        await publishAlertsChanged(companyId, total.filiais, total.usuarios)
        logger.info({ companyId, criados: total.criados, reabertos: total.reabertos, atualizados: total.atualizados, fechados: total.fechados }, "[alerts] Alertas reavaliados")
    }
    return total
}
