import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { GarimpeiroSettings, type IGarimpeiroSettings } from "@/lib/db/models/GarimpeiroSettings"
import { isColorToken } from "@/lib/constants/color-palette"
import { DEFAULT_ANALYSIS_WINDOW, DEFAULT_CLASSES, DEFAULT_REPURCHASE, DEFAULT_VARIETY_BASE, DEFAULT_WEIGHTS, GARIMPEIRO_SIGNALS, type SignalWeights, type VarietyBase } from "../constants"
import { classesSectionSchema, repurchaseSectionSchema, signalsSectionSchema, varietyBaseSchema } from "../schemas"
import type { GarimpeiroClassDto } from "../types"
import { sortClasses } from "../engine/scoring"
import { isGarimpeiroGlobalOn } from "./global-switch"

/**
 * Leitura da configuração do Garimpeiro (SOMENTE servidor). Empresa sem documento recebe o padrão
 * GRAVADO na primeira leitura (as classes precisam de id estável para filtros e histórico).
 */

export interface LoadedGarimpeiro {
    /** Efetivo: ligado na empresa E no interruptor global (Integrações › Inteligência artificial). */
    ativo: boolean
    /** Só o interruptor da empresa (Configurações › Agente Garimpeiro). */
    ativoEmpresa: boolean
    /** Interruptor global. */
    ativoGlobal: boolean
    ativadoEm: Date | null
    janelaMeses: 6 | 12 | 24
    pesos: SignalWeights
    variedadeBase: VarietyBase
    classes: GarimpeiroClassDto[]
    recompra: { periodoMeses: 12 | 24; tolerancia: number; minimoCompras: number }
    sugestaoIa: IGarimpeiroSettings["sugestaoIa"]
    execucao: IGarimpeiroSettings["execucao"]
    classificadoEm: Date | null
    primeiraClassificacaoEm: Date | null
    updatedAt: Date | null
}

const defaultClasses = () => DEFAULT_CLASSES.map((item) => ({ _id: new Types.ObjectId(), nome: item.nome, cor: item.cor, notaMin: item.notaMin }))

function normalizeWeights(raw: unknown): SignalWeights {
    const source = (raw ?? {}) as Record<string, unknown>
    if (!raw) return { ...DEFAULT_WEIGHTS }
    return Object.fromEntries(GARIMPEIRO_SIGNALS.map((signal) => [signal, Number.isFinite(Number(source[signal])) ? Number(source[signal]) : 0])) as SignalWeights
}

export function toLoaded(doc: Partial<IGarimpeiroSettings> | null, globalOn = true): LoadedGarimpeiro {
    const janela = signalsSectionSchema.shape.janelaMeses.safeParse(doc?.janelaMeses)
    // Configuração antiga sem `minimoCompras` vale com o padrão.
    const recompra = repurchaseSectionSchema.safeParse(doc?.recompra ? { ...DEFAULT_REPURCHASE, ...(doc.recompra as object) } : null)
    const classes = (doc?.classes ?? []).map((item) => ({ id: String(item._id), nome: item.nome, cor: isColorToken(item.cor) ? item.cor : "cinza", notaMin: item.notaMin }))
    return {
        ativo: doc?.ativo === true && globalOn,
        ativoEmpresa: doc?.ativo === true,
        ativoGlobal: globalOn,
        ativadoEm: doc?.ativadoEm ?? null,
        janelaMeses: janela.success ? janela.data : DEFAULT_ANALYSIS_WINDOW,
        pesos: normalizeWeights(doc?.pesos),
        variedadeBase: varietyBaseSchema.safeParse(doc?.variedadeBase).data ?? DEFAULT_VARIETY_BASE,
        classes: sortClasses(classes),
        recompra: recompra.success ? recompra.data : { ...DEFAULT_REPURCHASE },
        sugestaoIa: doc?.sugestaoIa ?? null,
        execucao: { status: doc?.execucao?.status ?? "ociosa", pendente: doc?.execucao?.pendente === true, iniciadaEm: doc?.execucao?.iniciadaEm ?? null, concluidaEm: doc?.execucao?.concluidaEm ?? null, falha: doc?.execucao?.falha ?? null },
        classificadoEm: doc?.classificadoEm ?? null,
        primeiraClassificacaoEm: doc?.primeiraClassificacaoEm ?? null,
        updatedAt: doc?.updatedAt ?? null,
    }
}

/** Configuração da empresa, criando o padrão (desligado) quando ainda não existe. */
export async function loadGarimpeiro(companyId: string): Promise<LoadedGarimpeiro> {
    await dbConnect()
    const id = new Types.ObjectId(companyId)
    let doc = (await GarimpeiroSettings.findOne({ companyId: id }).lean()) as IGarimpeiroSettings | null
    if (!doc) {
        doc = (await GarimpeiroSettings.findOneAndUpdate(
            { companyId: id },
            { $setOnInsert: { companyId: id, ativo: false, janelaMeses: DEFAULT_ANALYSIS_WINDOW, pesos: { ...DEFAULT_WEIGHTS }, classes: defaultClasses(), recompra: { ...DEFAULT_REPURCHASE } } },
            { upsert: true, returnDocument: "after" },
        ).lean()) as IGarimpeiroSettings | null
    }
    return toLoaded(doc, await isGarimpeiroGlobalOn())
}

/** Configuração quando o Garimpeiro está LIGADO (sem criar documento); desligado → `null`. */
export async function activeGarimpeiro(companyId: string): Promise<LoadedGarimpeiro | null> {
    await dbConnect()
    if (!(await isGarimpeiroGlobalOn())) return null
    const doc = (await GarimpeiroSettings.findOne({ companyId: new Types.ObjectId(companyId), ativo: true }).lean()) as IGarimpeiroSettings | null
    return doc ? toLoaded(doc) : null
}

/** Só o interruptor (sem criar documento): telas e filtros que dependem do Garimpeiro ligado. */
export async function isGarimpeiroActive(companyId: string): Promise<boolean> {
    if (!(await isGarimpeiroGlobalOn())) return false
    await dbConnect()
    return Boolean(await GarimpeiroSettings.exists({ companyId: new Types.ObjectId(companyId), ativo: true }))
}

/** Validação defensiva da seção de classes gravada (usada antes de classificar). */
export const validClasses = (classes: readonly GarimpeiroClassDto[]) => classesSectionSchema.safeParse({ classes }).success
