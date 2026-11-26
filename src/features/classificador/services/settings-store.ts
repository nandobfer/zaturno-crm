import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { ClassificadorSettings, type IClassificadorSettings } from "@/lib/db/models/ClassificadorSettings"
import { isColorToken } from "@/lib/constants/color-palette"
import { DEFAULT_ANALYSIS_WINDOW, DEFAULT_CLASSES, DEFAULT_REPURCHASE, DEFAULT_VARIETY_BASE, DEFAULT_WEIGHTS, CLASSIFICADOR_SIGNALS, type SignalWeights, type VarietyBase } from "../constants"
import { classesSectionSchema, repurchaseSectionSchema, signalsSectionSchema, varietyBaseSchema } from "../schemas"
import type { ClassificadorClassDto } from "../types"
import { sortClasses } from "../engine/scoring"
import { isClassificadorGlobalOn } from "./global-switch"

/**
 * Leitura da configuração do Classificador (SOMENTE servidor). Empresa sem documento recebe o padrão
 * GRAVADO na primeira leitura (as classes precisam de id estável para filtros e histórico).
 */

export interface LoadedClassificador {
    /** Efetivo: ligado na empresa E no interruptor global (Integrações › Inteligência artificial). */
    ativo: boolean
    /** Só o interruptor da empresa (Configurações › Agente Classificador). */
    ativoEmpresa: boolean
    /** Interruptor global. */
    ativoGlobal: boolean
    ativadoEm: Date | null
    janelaMeses: 6 | 12 | 24
    pesos: SignalWeights
    variedadeBase: VarietyBase
    classes: ClassificadorClassDto[]
    recompra: { periodoMeses: 12 | 24; tolerancia: number; minimoCompras: number }
    sugestaoIa: IClassificadorSettings["sugestaoIa"]
    execucao: IClassificadorSettings["execucao"]
    classificadoEm: Date | null
    primeiraClassificacaoEm: Date | null
    updatedAt: Date | null
}

const defaultClasses = () => DEFAULT_CLASSES.map((item) => ({ _id: new Types.ObjectId(), nome: item.nome, cor: item.cor, notaMin: item.notaMin }))

function normalizeWeights(raw: unknown): SignalWeights {
    const source = (raw ?? {}) as Record<string, unknown>
    if (!raw) return { ...DEFAULT_WEIGHTS }
    return Object.fromEntries(CLASSIFICADOR_SIGNALS.map((signal) => [signal, Number.isFinite(Number(source[signal])) ? Number(source[signal]) : 0])) as SignalWeights
}

export function toLoaded(doc: Partial<IClassificadorSettings> | null, globalOn = true): LoadedClassificador {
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
export async function loadClassificador(companyId: string): Promise<LoadedClassificador> {
    await dbConnect()
    const id = new Types.ObjectId(companyId)
    let doc = (await ClassificadorSettings.findOne({ companyId: id }).lean()) as IClassificadorSettings | null
    if (!doc) {
        doc = (await ClassificadorSettings.findOneAndUpdate(
            { companyId: id },
            { $setOnInsert: { companyId: id, ativo: false, janelaMeses: DEFAULT_ANALYSIS_WINDOW, pesos: { ...DEFAULT_WEIGHTS }, classes: defaultClasses(), recompra: { ...DEFAULT_REPURCHASE } } },
            { upsert: true, returnDocument: "after" },
        ).lean()) as IClassificadorSettings | null
    }
    return toLoaded(doc, await isClassificadorGlobalOn())
}

/** Configuração quando o Classificador está LIGADO (sem criar documento); desligado → `null`. */
export async function activeClassificador(companyId: string): Promise<LoadedClassificador | null> {
    await dbConnect()
    if (!(await isClassificadorGlobalOn())) return null
    const doc = (await ClassificadorSettings.findOne({ companyId: new Types.ObjectId(companyId), ativo: true }).lean()) as IClassificadorSettings | null
    return doc ? toLoaded(doc) : null
}

/** Só o interruptor (sem criar documento): telas e filtros que dependem do Classificador ligado. */
export async function isClassificadorActive(companyId: string): Promise<boolean> {
    if (!(await isClassificadorGlobalOn())) return false
    await dbConnect()
    return Boolean(await ClassificadorSettings.exists({ companyId: new Types.ObjectId(companyId), ativo: true }))
}

/** Validação defensiva da seção de classes gravada (usada antes de classificar). */
export const validClasses = (classes: readonly ClassificadorClassDto[]) => classesSectionSchema.safeParse({ classes }).success
