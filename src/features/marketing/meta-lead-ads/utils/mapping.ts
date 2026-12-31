import { clientEmailSchema } from "@/features/clients/schemas"
import { normalizeDocument } from "@/features/clients/utils/document"
import { normalizeLandline, normalizePhone } from "@/features/clients/utils/phone"
import { buildCustomFieldValuesSchema } from "@/features/custom-fields/schemas"
import type { CustomFieldDto, CustomFieldValue } from "@/features/custom-fields/types"
import { normalizeText, UF_OPTIONS } from "@/lib/constants/ufs"
import { CUSTOM_TARGET_PREFIX, FIXED_TARGET_LABELS, type FixedTarget } from "../constants"
import type { IMarketingMetaForm, IMetaFormConfig } from "@/lib/db/models/MarketingMetaForm"

/** Mapeamento do formulário para os campos do CRM (ZC-96). Módulo PURO: a simulação e o processamento usam o mesmo. */

type FormStructure = Pick<IMarketingMetaForm, "perguntas" | "avisos">

/** O que mudou na Meta desde que o mapeamento foi salvo (rótulos para a tela). Vazio = o mapeamento ainda vale. */
export function structureChanges(form: FormStructure, config: Pick<IMetaFormConfig, "campos" | "autorizacoes"> | null): string[] {
    if (!config) return []
    const questions = config.campos.flatMap(({ pergunta, tipo }) => {
        const current = form.perguntas.find((item) => item.chave === pergunta)
        return current && current.tipo === tipo ? [] : [current?.rotulo || pergunta]
    })
    // Texto diferente é outra manifestação: a caixa deixa de comprovar até alguém conferir.
    const disclaimers = config.autorizacoes.flatMap(({ aviso, texto }) => {
        const current = form.avisos.find((item) => item.chave === aviso)
        return current && current.texto === texto && !current.premarcada ? [] : [texto.slice(0, 80) || aviso]
    })
    return [...questions, ...disclaimers]
}

export interface MappedPerson {
    nome: string | null
    celular: string | null
    telefone: string | null
    email: string | null
    documento: string | null
    razaoSocial: string | null
    nomeFantasia: string | null
    cidade: string | null
    uf: string | null
    campos: Record<string, CustomFieldValue>
}

export interface MappedAnswers {
    pessoa: MappedPerson
    /** Por pergunta mapeada; `invalido` = a resposta não serve para o campo. */
    itens: Array<{ pergunta: string; destino: string; situacao: "aplicado" | "vazio" | "invalido" }>
}

const EMPTY: MappedPerson = { nome: null, celular: null, telefone: null, email: null, documento: null, razaoSocial: null, nomeFantasia: null, cidade: null, uf: null, campos: {} }

const limited = (max: number) => (value: string) => (value.length >= 2 && value.length <= max ? value : null)

const PARSERS: Record<FixedTarget, (value: string) => string | null> = {
    nome: limited(120),
    // Só celular de WhatsApp: fixo tem campo próprio.
    celular: (value) => {
        const phone = normalizePhone(value)
        return phone.whatsappValido ? phone.e164 : null
    },
    telefone: (value) => normalizeLandline(value),
    email: (value) => clientEmailSchema.safeParse(value).data ?? null,
    documento: (value) => normalizeDocument(value),
    razaoSocial: limited(200),
    nomeFantasia: limited(200),
    cidade: limited(120),
    uf: (value) => UF_OPTIONS.find((uf) => [uf.sigla, uf.nome].some((name) => normalizeText(name) === normalizeText(value)))?.sigla ?? null,
}

export const targetLabel = (target: string, fields: readonly Pick<CustomFieldDto, "chave" | "rotulo">[]): string =>
    target.startsWith(CUSTOM_TARGET_PREFIX) ? (fields.find((field) => field.chave === target.slice(CUSTOM_TARGET_PREFIX.length))?.rotulo ?? "Campo removido") : FIXED_TARGET_LABELS[target as FixedTarget]

export function mapAnswers(form: FormStructure, config: Pick<IMetaFormConfig, "campos">, respostas: ReadonlyArray<{ pergunta: string; valores: string[] }>, fields: readonly CustomFieldDto[]): MappedAnswers {
    const pessoa: MappedPerson = { ...EMPTY, campos: {} }
    const itens = config.campos.map(({ pergunta, destino }): MappedAnswers["itens"][number] => {
        const question = form.perguntas.find((item) => item.chave === pergunta)
        // Múltipla escolha pode vir com a chave da opção no lugar do texto.
        const values = (respostas.find((item) => item.pergunta === pergunta)?.valores ?? [])
            .map((value) => question?.opcoes.find((option) => option.chave === value)?.valor || value)
            .map((value) => value.trim())
            .filter(Boolean)
        const item = { pergunta: question?.rotulo || pergunta, destino: targetLabel(destino, fields) }
        if (values.length === 0) return { ...item, situacao: "vazio" }
        if (!destino.startsWith(CUSTOM_TARGET_PREFIX)) {
            const parsed = PARSERS[destino as FixedTarget](values[0]!)
            if (!parsed) return { ...item, situacao: "invalido" }
            pessoa[destino as FixedTarget] = parsed
            return { ...item, situacao: "aplicado" }
        }
        const field = fields.find((candidate) => `${CUSTOM_TARGET_PREFIX}${candidate.chave}` === destino)
        const parsed = field && buildCustomFieldValuesSchema([field]).safeParse({ [field.chave]: field.tipo === "lista_multipla" ? values : values[0] })
        if (!field || !parsed?.success) return { ...item, situacao: "invalido" }
        pessoa.campos[field.chave] = parsed.data[field.chave] ?? null
        return { ...item, situacao: "aplicado" }
    })
    return { pessoa, itens }
}
