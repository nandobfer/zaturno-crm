import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { DataSource, type IDataSource } from "@/lib/db/models/DataSource"
import { SYSTEM_USER, createAuditContext } from "@/lib/db/plugins/audit.plugin"
import { recordAudit } from "@/lib/audit/record"
import { CONNECTORS, type ConnectorCapability, type ConnectorId, type DataEntity } from "../constants"
import { resolvePanels, type PanelSetting } from "../panels/config"

/**
 * Fontes de dados de uma empresa (ADR 0001). Uma fonte dona por entidade: quem pergunta "de onde
 * vêm os clientes desta empresa?" recebe uma fonte ou `null` (cadastro manual).
 */

export interface SourceRef {
    id: string
    conector: ConnectorId
    nome: string
    /** Painéis da ficha (ligados/ordem da empresa); preenchido por `getEntitySource`. Ausente = todos ligados. */
    paineis?: PanelSetting[]
}

const ref = (source: Pick<IDataSource, "_id" | "conector" | "nome">): SourceRef => ({ id: String(source._id), conector: source.conector as ConnectorId, nome: source.nome })

/** A fonte dona da entidade na empresa (ativa), ou `null` = cadastro manual/planilha. */
export async function getEntitySource(companyId: string, entidade: DataEntity): Promise<SourceRef | null> {
    await dbConnect()
    const source = await DataSource.findOne({ companyId, entidades: entidade, ativo: true }).select("_id conector nome parametros.paineis").lean()
    if (!source) return null
    const base = ref(source)
    return { ...base, paineis: resolvePanels(CONNECTORS[base.conector].capacidades, (source.parametros as { paineis?: unknown } | undefined)?.paineis) }
}

export function hasCapability(source: SourceRef | null, capacidade: ConnectorCapability): boolean {
    return Boolean(source && CONNECTORS[source.conector].capacidades.includes(capacidade))
}

/**
 * Fonte do conector na empresa, criada se não existir. Ao criar, recebe as `entidades` que ainda
 * não têm dona (nunca toma a entidade de outra fonte).
 */
export async function ensureSource(companyId: string, conector: ConnectorId, entidades: readonly DataEntity[], actor: { userId?: string; authId?: string } = {}): Promise<SourceRef> {
    await dbConnect()
    const existing = await DataSource.findOne({ companyId, conector }).select("_id conector nome").lean()
    if (existing) return ref(existing)
    const taken = new Set((await DataSource.distinct("entidades", { companyId })) as string[])
    const free = entidades.filter((entidade) => !taken.has(entidade))
    const source = new DataSource({ companyId: new Types.ObjectId(companyId), conector, nome: CONNECTORS[conector].nome, entidades: free })
    source.set("_auditContext", createAuditContext(actor.authId ?? SYSTEM_USER))
    await source.save()
    await recordAudit({ companyId, userId: actor.userId ?? SYSTEM_USER, authId: actor.authId, entidade: "FonteDeDados", entidadeId: String(source._id), acao: "CRIAR", depois: { conector, entidades: free } })
    return ref(source)
}

export interface SyncState {
    sincronizadoEm: Date | null
    falha: { em: Date; erro: string } | null
}

export async function getSyncState(sourceId: string, entidade: DataEntity): Promise<SyncState> {
    await dbConnect()
    const source = await DataSource.findById(sourceId).select("sincronizacao").lean()
    const state = (source?.sincronizacao as Record<string, Partial<SyncState>> | undefined)?.[entidade]
    return { sincronizadoEm: state?.sincronizadoEm ?? null, falha: state?.falha ?? null }
}

export async function markSyncSuccess(sourceId: string, entidade: DataEntity, now: Date): Promise<void> {
    await DataSource.updateOne({ _id: sourceId }, { $set: { [`sincronizacao.${entidade}`]: { sincronizadoEm: now, falha: null } } })
}

export async function markSyncFailure(sourceId: string, entidade: DataEntity, now: Date, erro: string): Promise<void> {
    await DataSource.updateOne({ _id: sourceId }, { $set: { [`sincronizacao.${entidade}.falha`]: { em: now, erro: erro.slice(0, 300) } } })
}
