import { ITEMS_TOKEN, PROPOSAL_VARIABLES, type ProposalVariableKey } from "../constants"

/**
 * Texto da proposta: o modelo tem variáveis `{{chave}}`; `{{itens}}` numa linha sozinha vira a
 * tabela de itens. A mesma função monta a prévia (tela) e o PDF (servidor), então o que se vê é
 * o que sai. Linha que fica vazia só por causa de uma variável vazia (ex.: `{{economia}}` sem
 * oferta) some; variável desconhecida fica como foi escrita.
 */

export type ProposalVariables = Partial<Record<ProposalVariableKey, string>>

export type ProposalBlock = { kind: "items" } | { kind: "paragraph"; lines: string[] }

const KNOWN = new Set<string>(PROPOSAL_VARIABLES.map((item) => item.key))
const VARIABLE = /\{\{\s*([a-zA-Z.]+)\s*\}\}/g

export const brl = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })

/** Data no fuso de Brasília (o servidor roda em UTC). */
export const brDate = (value: Date | string) => new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo" }).format(new Date(value))

export const formatProposalNumber = (numero: number) => String(numero).padStart(6, "0")

/** Título do documento sem acento, espaço nem símbolo ("Orçamento técnico" → "Orcamento-tecnico"). */
export const fileSlug = (titulo: string) =>
    titulo
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^A-Za-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "") || "Proposta"

/** Nome do arquivo com o título da categoria (RF-019): `Orcamento-000124-v1.pdf`. */
export const proposalFileName = (numero: string, versao: number, titulo = "Proposta") => `${fileSlug(titulo)}-${numero}-v${versao}.pdf`

/** "Orçamento nº 000124 · v1" (cabeçalho do PDF, telas e avisos). */
export const documentTitle = (titulo: string, numero: string, versao: number) => `${titulo} nº ${numero} · v${versao}`

/** Validade: hoje + dias. */
export const validUntil = (from: Date, dias: number) => new Date(from.getTime() + dias * 24 * 60 * 60 * 1000)

export const economyPhrase = (economia: number) => (economia > 0.009 ? `Você economiza ${brl(economia)} com as ofertas vigentes.` : "")

export interface ProposalVariablesInput {
    contatoNome: string
    clienteNome: string
    clienteNomeFantasia?: string | null
    clienteDocumento: string
    clienteCidade?: string
    clienteUf?: string
    /** Vendedor do cliente (responsável do lead); sem ele, quem gera. */
    responsavelNome?: string | null
    empresaNome: string
    filialNome: string
    vendedor: { nome: string; telefone: string; email: string }
    numero: string
    total: number
    economia: number
    pagamento: string
    validaAte: Date
    emitidaEm: Date
}

export function proposalVariables(input: ProposalVariablesInput): ProposalVariables {
    return {
        "contato.nome": input.contatoNome,
        "contato.primeiroNome": input.contatoNome.trim().split(/\s+/)[0] ?? "",
        "cliente.nome": input.clienteNome,
        "cliente.nomeFantasia": input.clienteNomeFantasia || input.clienteNome,
        "cliente.documento": input.clienteDocumento,
        "cliente.cidade": input.clienteCidade ?? "",
        "cliente.uf": input.clienteUf ?? "",
        "responsavel.vendedor": input.responsavelNome || input.vendedor.nome,
        "empresa.nome": input.empresaNome,
        "filial.nome": input.filialNome,
        "vendedor.nome": input.vendedor.nome,
        "vendedor.telefone": input.vendedor.telefone,
        "vendedor.email": input.vendedor.email,
        "proposta.numero": input.numero,
        total: brl(input.total),
        economia: economyPhrase(input.economia),
        pagamento: input.pagamento,
        validade: brDate(input.validaAte),
        data: brDate(input.emitidaEm),
    }
}

/** Troca as variáveis de uma linha; `null` = a linha só tinha variáveis vazias (some). */
export function fillLine(line: string, vars: ProposalVariables): string | null {
    let hadVariable = false
    const filled = line.replace(VARIABLE, (match, key: string) => {
        if (!KNOWN.has(key) || key === "itens") return key === "itens" ? "" : match
        hadVariable = true
        return vars[key as ProposalVariableKey] ?? ""
    })
    return hadVariable && filled.trim() === "" ? null : filled
}

/** Texto do modelo → blocos (parágrafos e a tabela de itens), com as variáveis preenchidas. */
export function proposalBlocks(texto: string, vars: ProposalVariables): ProposalBlock[] {
    const blocks: ProposalBlock[] = []
    let paragraph: string[] = []
    const flush = () => {
        while (paragraph.length && paragraph[paragraph.length - 1]!.trim() === "") paragraph.pop()
        if (paragraph.length) blocks.push({ kind: "paragraph", lines: paragraph })
        paragraph = []
    }
    for (const raw of texto.replace(/\r\n?/g, "\n").split("\n")) {
        if (raw.trim() === ITEMS_TOKEN) {
            flush()
            blocks.push({ kind: "items" })
            continue
        }
        if (raw.trim() === "") {
            flush()
            continue
        }
        const line = fillLine(raw, vars)
        if (line !== null) paragraph.push(line)
    }
    flush()
    return blocks
}
