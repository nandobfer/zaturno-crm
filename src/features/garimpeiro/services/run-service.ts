import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Client } from "@/lib/db/models/Client"
import { Company } from "@/lib/db/models/Company"
import { GarimpeiroRun, type IGarimpeiroCandidate, type IGarimpeiroRun, type IGarimpeiroStep } from "@/lib/db/models/GarimpeiroRun"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { RUN_STATUSES, type GarimpeiroRunStatus } from "../constants"
import type { GarimpeiroRunDto, GarimpeiroRunsPageDto } from "../types"
import { reasonTexts } from "./reason-service"

/**
 * Execuções do Agente Garimpeiro (ZC-50): gravação do rastro do turno e leitura do histórico (aba da empresa e aba
 * global). Os DTOs não trazem prompt, nome de provedor nem detalhe técnico do erro.
 */

const STEP_MAX = 120
const DETAIL_MAX = 400

export async function appendStep(runId: Types.ObjectId | string, step: Omit<IGarimpeiroStep, "em"> & { em?: Date }): Promise<void> {
    const entry = { ...step, em: step.em ?? new Date(), detalhe: step.detalhe.slice(0, DETAIL_MAX) }
    await GarimpeiroRun.updateOne({ _id: runId }, { $push: { passos: { $each: [entry], $slice: -STEP_MAX } } })
}

export async function appendCandidate(runId: Types.ObjectId | string, candidate: IGarimpeiroCandidate): Promise<void> {
    await GarimpeiroRun.updateOne({ _id: runId }, { $push: { candidatas: candidate } })
}

export async function bumpConsumption(runId: Types.ObjectId | string, inc: Partial<Record<"tokensEntrada" | "tokensSaida" | "buscas" | "paginas" | "custoBuscaUsd" | "jev", number>>): Promise<void> {
    const $inc = Object.fromEntries(Object.entries(inc).filter(([, value]) => typeof value === "number" && value !== 0).map(([key, value]) => [`consumo.${key}`, value]))
    if (Object.keys($inc).length) await GarimpeiroRun.updateOne({ _id: runId }, { $inc })
}

const iso = (value: Date | null | undefined) => (value ? new Date(value).toISOString() : null)

export function toRunDto(run: IGarimpeiroRun, extra: { empresa?: GarimpeiroRunDto["empresa"]; cliente?: string | null; motivos?: ReadonlyMap<string, string> } = {}): GarimpeiroRunDto {
    return {
        id: String(run._id),
        empresa: extra.empresa ?? null,
        status: run.status,
        origem: run.origem,
        resultado: run.resultado ?? null,
        motivoRecusa: run.motivoRecusa ?? null,
        repeticoes: run.repeticoes ?? 0,
        resumo: run.resumo ?? null,
        queuedAt: new Date(run.queuedAt).toISOString(),
        startedAt: iso(run.startedAt),
        finishedAt: iso(run.finishedAt),
        durationMs: run.durationMs ?? null,
        entregue: run.clientId ? { clientId: String(run.clientId), nome: extra.cliente ?? "Cliente removido", leadId: run.leadId ? String(run.leadId) : null } : null,
        candidatas: (run.candidatas ?? []).map((candidate) => ({
            nome: candidate.nome,
            site: candidate.site ?? null,
            pontuacao: candidate.pontuacao ?? [],
            total: candidate.total,
            minima: candidate.minima,
            descarte: candidate.descarte
                ? {
                      motivo: candidate.descarte.motivo,
                      detalhe: candidate.descarte.detalhe,
                      motivoId: candidate.descarte.motivoId ?? null,
                      motivoTexto: candidate.descarte.motivoId ? (extra.motivos?.get(candidate.descarte.motivoId) ?? null) : null,
                  }
                : null,
            entregue: candidate.entregue,
        })),
        consumo: {
            tokensEntrada: run.consumo?.tokensEntrada ?? 0,
            tokensSaida: run.consumo?.tokensSaida ?? 0,
            buscas: run.consumo?.buscas ?? 0,
            paginas: run.consumo?.paginas ?? 0,
            custoBuscaUsd: run.consumo?.custoBuscaUsd ?? 0,
            jev: run.consumo?.jev ?? 0,
        },
        erro: run.erro ?? null,
    }
}

export interface RunsQuery {
    page: number
    pageSize: number
    status?: GarimpeiroRunStatus | null
}

async function clientNames(runs: IGarimpeiroRun[]): Promise<Map<string, string>> {
    const ids = runs.map((run) => run.clientId).filter((id): id is Types.ObjectId => Boolean(id))
    if (!ids.length) return new Map()
    const rows = (await Client.find({ _id: { $in: ids } }).select("razaoSocial nomeFantasia").lean()) as Array<{ _id: Types.ObjectId; razaoSocial: string; nomeFantasia?: string | null }>
    return new Map(rows.map((row) => [String(row._id), row.nomeFantasia || row.razaoSocial]))
}

async function page(filter: Record<string, unknown>, query: RunsQuery, withCompany: boolean): Promise<GarimpeiroRunsPageDto> {
    await dbConnect()
    const where = { ...filter, ...(query.status && RUN_STATUSES.includes(query.status) ? { status: query.status } : {}) }
    const [rows, total] = await Promise.all([
        GarimpeiroRun.find(where)
            .sort({ queuedAt: -1 })
            .skip((query.page - 1) * query.pageSize)
            .limit(query.pageSize)
            .select("-passos")
            .lean() as Promise<IGarimpeiroRun[]>,
        GarimpeiroRun.countDocuments(where),
    ])
    const names = await clientNames(rows)
    const companies = withCompany ? await companyRefs(rows.map((row) => row.companyId)) : new Map<string, NonNullable<GarimpeiroRunDto["empresa"]>>()
    return {
        items: rows.map((row) => toRunDto(row, { cliente: row.clientId ? names.get(String(row.clientId)) : null, empresa: companies.get(String(row.companyId)) ?? null })),
        total,
        page: query.page,
        pageSize: query.pageSize,
    }
}

async function companyRefs(ids: Types.ObjectId[]): Promise<Map<string, NonNullable<GarimpeiroRunDto["empresa"]>>> {
    const unique = [...new Set(ids.map(String))]
    if (!unique.length) return new Map()
    const rows = (await Company.find({ _id: { $in: unique } }).select("nome slug").lean()) as Array<{ _id: Types.ObjectId; nome: string; slug: string }>
    return new Map(rows.map((row) => [String(row._id), { id: String(row._id), nome: row.nome, slug: row.slug }]))
}

/**
 * Escopo de filial de `garimpeiro.view` nas execuções da empresa: perfil restrito vê as execuções sem cliente
 * entregue (recusadas, sem resultado, falhas) e as que entregaram cliente de uma filial sua.
 */
export async function companyRunsFilter(ctx: CompanyContext): Promise<Record<string, unknown>> {
    const { companyId, filialId, _id, ...rest } = await ctx.scopedFilter("garimpeiro.view", { filial: "filialId" })
    if (filialId === undefined && _id === undefined) return { companyId, ...rest }
    return { companyId, ...rest, $or: [{ clientId: null }, ...(_id === undefined ? [{ filialId }] : [])] }
}

/** Execuções de UMA empresa (Configurações › Agente Garimpeiro › Execuções), no escopo de filial. */
export const listCompanyRuns = async (ctx: CompanyContext, query: RunsQuery) => page(await companyRunsFilter(ctx), query, false)

/** Execuções de todas as empresas ou de uma (Integrações › IA › Agente Garimpeiro › Execuções). */
export const listGlobalRuns = (query: RunsQuery & { companyId?: string | null }) =>
    page(query.companyId && Types.ObjectId.isValid(query.companyId) ? { companyId: new Types.ObjectId(query.companyId) } : {}, query, true)

/** Detalhe com o rastro; `ctx` presente = só da empresa e no escopo de filial (fora dele → 404, como se não existisse). */
export async function getRunDetail(runId: string, ctx: CompanyContext | null): Promise<GarimpeiroRunDto & { passos: Array<{ em: string; tipo: IGarimpeiroStep["tipo"]; rotulo: string; detalhe: string; durationMs: number | null }> }> {
    await dbConnect()
    if (!Types.ObjectId.isValid(runId)) throw new DomainError(404, "Execução não encontrada", "NOT_FOUND")
    const companyId = ctx?.companyId ?? null
    const run = (await GarimpeiroRun.findOne({ ...(ctx ? await companyRunsFilter(ctx) : {}), _id: runId }).lean()) as IGarimpeiroRun | null
    if (!run) throw new DomainError(404, "Execução não encontrada", "NOT_FOUND")
    const names = await clientNames([run])
    const empresa = companyId ? null : ((await companyRefs([run.companyId])).get(String(run.companyId)) ?? null)
    const motivoIds = (run.candidatas ?? []).map((candidate) => candidate.descarte?.motivoId).filter((id): id is string => Boolean(id))
    const motivos = await reasonTexts(String(run.companyId), motivoIds)
    return {
        ...toRunDto(run, { cliente: run.clientId ? names.get(String(run.clientId)) : null, empresa, motivos }),
        passos: (run.passos ?? []).map((step) => ({ em: new Date(step.em).toISOString(), tipo: step.tipo, rotulo: step.rotulo, detalhe: step.detalhe, durationMs: step.durationMs ?? null })),
    }
}
