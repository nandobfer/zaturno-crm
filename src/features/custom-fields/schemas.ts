import { z } from "zod"
import { normalizeText } from "@/lib/constants/ufs"
import { formatNumberBR } from "@/lib/format"
import {
    CUSTOM_FIELD_DECIMALS,
    CUSTOM_FIELD_ENTITIES,
    CUSTOM_FIELD_FILLERS,
    CUSTOM_FIELD_LIMITS as L,
    CUSTOM_FIELD_TONES,
    CUSTOM_FIELD_TYPES,
    DEFAULT_DECIMALS,
    LEGACY_DECIMALS,
    LIST_TYPES,
    usoDisponivel,
    type CustomFieldType,
} from "./constants"
import type { CustomFieldDto, CustomFieldValue } from "./types"

/**
 * Schemas dos campos personalizados: a DEFINIÇÃO (aba "Ficha do cliente", API e
 * formulário) e o gerador da validação dos VALORES (`buildCustomFieldValuesSchema`), o único usado
 * pela tela, pela API, pela planilha e pelo motor das fontes. Módulo puro.
 */

const objectId = z.string().regex(/^[a-f0-9]{24}$/i, "Identificador inválido")

export const customFieldKeySchema = z
    .string()
    .trim()
    .regex(/^[a-z][a-z0-9_]*$/, "Use letras minúsculas, números e _ (começando por letra)")
    .min(2, "Informe ao menos 2 caracteres")
    .max(L.chave, `Máximo de ${L.chave} caracteres`)

/** Chave estável a partir do rótulo: "Veículos na frota" → `veiculos_na_frota`. */
export function customFieldKeyFromLabel(rotulo: string): string {
    const base = normalizeText(rotulo).replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "")
    const key = /^[a-z]/.test(base) ? base : `campo_${base}`
    return key.slice(0, L.chave).replace(/_+$/, "") || "campo"
}

const optionsSchema = z
    .array(z.string().trim().min(1, "Opção vazia").max(L.opcao, `Cada opção tem no máximo ${L.opcao} caracteres`))
    .max(L.opcoes, `Máximo de ${L.opcoes} opções`)
    .superRefine((options, ctx) => {
        const seen = new Set<string>()
        for (const option of options) {
            const key = normalizeText(option)
            if (seen.has(key)) ctx.addIssue({ code: "custom", message: `Opção repetida: ${option}` })
            seen.add(key)
        }
    })

const usesSchema = z.object({
    lista: z.boolean().default(false),
    filtro: z.boolean().default(false),
    /** Card do kanban do funil (só cliente; nas demais entidades vira `false`). */
    funil: z.boolean().default(false),
})

const presentationSchema = z.object({
    destaque: z.boolean().default(false),
    tom: z.enum(CUSTOM_FIELD_TONES).default("neutro"),
    tempoDecorrido: z.boolean().default(false),
})

const always = () => true

/** Criação de um campo. A chave é gerada do rótulo quando não vem; tipo e chave nunca mudam depois. */
export const customFieldInputSchema = z
    .object({
        entidade: z.enum(CUSTOM_FIELD_ENTITIES).default("clientes"),
        rotulo: z.string().trim().min(2, "Informe ao menos 2 caracteres").max(L.rotulo, `Máximo de ${L.rotulo} caracteres`),
        chave: customFieldKeySchema.optional(),
        descricao: z.string().trim().max(L.descricao, `Máximo de ${L.descricao} caracteres`).default(""),
        tipo: z.enum(CUSTOM_FIELD_TYPES, { message: "Escolha o tipo do campo" }),
        opcoes: optionsSchema.default([]),
        /** Só número: inteiro (padrão) ou decimal (até 2 casas). */
        casasDecimais: z.enum(CUSTOM_FIELD_DECIMALS).nullable().default(DEFAULT_DECIMALS),
        preenchidoPor: z.enum(CUSTOM_FIELD_FILLERS).default("usuarios"),
        /** Coluna do conector da fonte dona (só "fonte"). */
        colunaFonte: z.string().trim().max(60).nullable().default(null),
        obrigatorio: z.boolean().default(false),
        /** Só produto: atributo interno nunca vai ao Agente Vendedor. */
        interno: z.boolean().default(false),
        grupo: z.string().trim().max(L.grupo, `Máximo de ${L.grupo} caracteres`).default(""),
        usos: usesSchema.default({ lista: false, filtro: false, funil: false }),
        apresentacao: presentationSchema.default({ destaque: false, tom: "neutro", tempoDecorrido: false }),
    })
    // Lista da fonte pode começar sem opções: elas chegam (e crescem) pela sincronização.
    .refine((value) => !LIST_TYPES.includes(value.tipo) || value.preenchidoPor === "fonte" || value.opcoes.length > 0, { path: ["opcoes"], message: "Informe ao menos uma opção", when: always })
    .transform((value) => ({
        ...value,
        opcoes: LIST_TYPES.includes(value.tipo) ? value.opcoes : [],
        casasDecimais: value.tipo === "numero" ? (value.casasDecimais ?? DEFAULT_DECIMALS) : null,
        // Campo da fonte não é obrigatório na tela: quem preenche é a fonte.
        obrigatorio: value.preenchidoPor === "usuarios" && value.obrigatorio,
        colunaFonte: value.preenchidoPor === "fonte" ? value.colunaFonte || null : null,
        interno: value.entidade === "produtos" && value.interno,
        usos: { ...value.usos, funil: usoDisponivel("funil", value.entidade) && value.usos.funil },
    }))
export type CustomFieldInput = z.input<typeof customFieldInputSchema>
export type CustomFieldData = z.output<typeof customFieldInputSchema>

/** Edição: tudo menos chave, tipo e entidade. Opções só crescem (o servidor confere). */
export const customFieldUpdateSchema = z.object({
    rotulo: z.string().trim().min(2, "Informe ao menos 2 caracteres").max(L.rotulo, `Máximo de ${L.rotulo} caracteres`).optional(),
    descricao: z.string().trim().max(L.descricao, `Máximo de ${L.descricao} caracteres`).optional(),
    opcoes: optionsSchema.optional(),
    /** Só vale para campo número (o servidor ignora nos demais tipos). */
    casasDecimais: z.enum(CUSTOM_FIELD_DECIMALS).optional(),
    preenchidoPor: z.enum(CUSTOM_FIELD_FILLERS).optional(),
    colunaFonte: z.string().trim().max(60).nullable().optional(),
    obrigatorio: z.boolean().optional(),
    interno: z.boolean().optional(),
    grupo: z.string().trim().max(L.grupo, `Máximo de ${L.grupo} caracteres`).optional(),
    // Sem `.default()` dentro: `usos: { lista: true }` não pode desligar o filtro (nem a apresentação voltar ao padrão).
    usos: z.object({ lista: usesSchema.shape.lista.unwrap(), filtro: usesSchema.shape.filtro.unwrap(), funil: usesSchema.shape.funil.unwrap() }).partial().optional(),
    apresentacao: z
        .object({ destaque: presentationSchema.shape.destaque.unwrap(), tom: presentationSchema.shape.tom.unwrap(), tempoDecorrido: presentationSchema.shape.tempoDecorrido.unwrap() })
        .partial()
        .optional(),
    /** `true` arquiva (some das telas, o valor fica gravado); `false` restaura. */
    arquivado: z.boolean().optional(),
})
export type CustomFieldUpdate = z.output<typeof customFieldUpdateSchema>

export const customFieldReorderSchema = z.object({
    entidade: z.enum(CUSTOM_FIELD_ENTITIES).default("clientes"),
    ids: z.array(objectId).min(1, "Informe a ordem dos campos"),
})

// ---------------------------------------------------------------------------------------------
// Valores
// ---------------------------------------------------------------------------------------------

type FieldDef = Pick<CustomFieldDto, "chave" | "rotulo" | "tipo" | "opcoes" | "obrigatorio"> & Partial<Pick<CustomFieldDto, "casasDecimais">>

const isEmpty = (value: unknown) =>
    value === undefined || value === null || (typeof value === "string" && value.trim() === "") || (Array.isArray(value) && value.length === 0)

/**
 * Número digitado: aceita número, o formato brasileiro ("1.234,56", "1.250" = mil duzentos e
 * cinquenta) e o ponto decimal quando não é separador de milhar ("1234.5", "1.5").
 */
export function toNumber(value: unknown): unknown {
    if (typeof value !== "string") return value
    const text = value.trim().replace(/^R\$\s*/i, "")
    const thousandsOnly = /^-?\d{1,3}(\.\d{3})+$/.test(text)
    const normalized = text.includes(",") ? text.replace(/\./g, "").replace(",", ".") : thousandsOnly ? text.replace(/\./g, "") : text
    return normalized === "" || Number.isNaN(Number(normalized)) ? value : Number(normalized)
}

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/

function toDay(value: unknown): unknown {
    if (value instanceof Date) return Number.isNaN(value.getTime()) ? value : value.toISOString().slice(0, 10)
    if (typeof value !== "string") return value
    const text = value.trim()
    const br = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text)
    if (br) return `${br[3]}-${br[2]}-${br[1]}`
    // ISO com hora: fica o dia (as datas sem hora das fontes chegam como meia-noite UTC).
    return /^\d{4}-\d{2}-\d{2}T/.test(text) ? text.slice(0, 10) : text
}

function isRealDay(value: string): boolean {
    const match = DAY.exec(value)
    if (!match) return false
    const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])))
    return date.toISOString().slice(0, 10) === value
}

function toBoolean(value: unknown): unknown {
    if (typeof value !== "string") return value
    const text = normalizeText(value)
    if (["sim", "s", "true", "1"].includes(text)) return true
    if (["nao", "n", "false", "0"].includes(text)) return false
    return value
}

function optionSchema(def: FieldDef) {
    const byKey = new Map(def.opcoes.map((option) => [normalizeText(option), option]))
    const message = `Escolha uma das opções de ${def.rotulo}: ${def.opcoes.join(", ")}`
    // Aceita a opção sem acento/caixa e grava como está na definição.
    return z.string().transform((value, ctx) => {
        const option = byKey.get(normalizeText(value))
        if (option) return option
        ctx.addIssue({ code: "custom", message })
        return z.NEVER
    })
}

const roundCents = (value: number) => Math.round(value * 100) / 100

/** Casas decimais efetivas de um campo número (campo antigo sem a opção = decimal). */
export const numberDecimals = (def: Partial<Pick<CustomFieldDto, "casasDecimais">>) => def.casasDecimais ?? LEGACY_DECIMALS

/**
 * Número e moeda: a partir de 0, até o teto, inteiro quando o campo é inteiro e
 * decimais arredondados a 2 casas.
 */
function amountSchema(def: FieldDef) {
    const isMoney = def.tipo === "moeda"
    const invalid = `${def.rotulo}: ${isMoney ? "informe um valor em reais" : "informe um número"}`
    const base = z.number({ message: invalid }).finite(invalid)
    const integer = !isMoney && numberDecimals(def) === "inteiro"
    const max = isMoney ? L.moedaMax : L.numeroMax
    const maxText = isMoney ? `R$ ${formatNumberBR(max)}` : formatNumberBR(max, 0)
    return z.preprocess(
        toNumber,
        base
            .superRefine((value, ctx) => {
                if (value < 0) ctx.addIssue({ code: "custom", message: `${def.rotulo}: informe um valor a partir de 0` })
                else if (integer && !Number.isInteger(value)) ctx.addIssue({ code: "custom", message: `${def.rotulo}: informe um número inteiro` })
                else if (roundCents(value) > max) ctx.addIssue({ code: "custom", message: `${def.rotulo}: o valor máximo é ${maxText}` })
            })
            .transform(roundCents),
    )
}

function valueSchema(def: FieldDef): z.ZodType<Exclude<CustomFieldValue, null>> {
    const type: CustomFieldType = def.tipo
    switch (type) {
        case "texto":
            return z.string({ message: `${def.rotulo}: informe um texto` }).trim().max(L.texto, `${def.rotulo}: máximo de ${L.texto} caracteres`)
        case "numero":
        case "moeda":
            return amountSchema(def) as z.ZodType<number>
        case "data":
            return z.preprocess(toDay, z.string({ message: `${def.rotulo}: informe uma data` }).refine(isRealDay, `${def.rotulo}: informe uma data válida (dd/mm/aaaa)`))
        case "sim_nao":
            return z.preprocess(toBoolean, z.boolean({ message: `${def.rotulo}: informe sim ou não` }))
        case "lista":
            return optionSchema(def)
        case "lista_multipla":
            return z
                .array(optionSchema(def), { message: `${def.rotulo}: escolha as opções` })
                .transform((values) => [...new Set(values)])
    }
}

/**
 * Validação dos valores dos campos de uma empresa (objeto `campos`). Chave fora das definições é
 * recusada. Vazio (`""`, `[]`, `null`) vira `null` (limpa). Sem `exigirObrigatorios`, campo
 * ausente fica de fora (a API e o PATCH podem mandar só o que mudou); com ele (formulário), os
 * obrigatórios precisam de valor. Número e moeda seguem mínimo 0, teto e casas decimais.
 */
export function buildCustomFieldValuesSchema(defs: readonly FieldDef[], { exigirObrigatorios = false }: { exigirObrigatorios?: boolean } = {}) {
    const shape: Record<string, z.ZodType> = {}
    for (const def of defs) {
        const field = z.preprocess((value) => (isEmpty(value) ? null : value), valueSchema(def).nullable())
        shape[def.chave] =
            exigirObrigatorios && def.obrigatorio ? field.refine((value) => value !== null, `Preencha ${def.rotulo}`) : field.optional()
    }
    return z.object(shape).strict() as unknown as z.ZodType<Record<string, CustomFieldValue>>
}

/** Mensagens por chave (`{ veiculos: "…" }`); chave desconhecida vira "Campo desconhecido: x". */
export function customFieldIssues(error: z.ZodError): Record<string, string> {
    const issues: Record<string, string> = {}
    for (const issue of error.issues) {
        if (issue.code === "unrecognized_keys") {
            for (const key of issue.keys) issues[key] = `Campo desconhecido: ${key}`
            continue
        }
        const key = String(issue.path[0] ?? "campos")
        issues[key] ??= issue.message
    }
    return issues
}
