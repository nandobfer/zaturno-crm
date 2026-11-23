/**
 * Quadro do funil configurável por empresa (ZC-29, modelo do quadro de tarefas do Opex). Módulo PURO
 * (cliente e servidor): chave estável × rótulo editável, ordem num documento à parte, automações que
 * apontam para colunas e as três colunas de desfecho com papel fixo (`convertido`, `perdido`, `opt_out`).
 */

/** Chave de coluna: minúsculas, dígitos, hífen e `_` das chaves legadas (ex.: `venda_quente`, `col-3f8a1b2c4d5e`). */
export const COLUMN_KEY_PATTERN = /^[a-z0-9][a-z0-9_-]{0,39}$/

export const COLUMN_NAME_MAX = 40
export const COLUMN_DESCRIPTION_MAX = 400

/** Teto de colunas por empresa (todas, inclusive os desfechos): a ordem e os filtros por etapa cabem nos schemas. */
export const MAX_FUNNEL_COLUMNS = 50

/** Ícones das colunas, do registro aprovado do Design System (`components/zaturno/icons`); rótulos em `components/board/column-icons.tsx`. */
export const COLUMN_ICON_KEYS = [
    "star",
    "heart",
    "megaphone",
    "clock",
    "eye",
    "search",
    "message-square",
    "users",
    "user",
    "user-check",
    "contact",
    "check",
    "circle-check",
    "circle-alert",
    "triangle-alert",
    "circle-x",
    "ban",
    "archive-restore",
    "shield-check",
    "handshake",
    "hand-coins",
    "tag",
    "package",
    "truck",
    "calendar-days",
    "clipboard-list",
    "list-checks",
    "funnel",
    "activity",
    "trending-up",
    "sparkles",
    "mail",
] as const
export type FunnelColumnIcon = (typeof COLUMN_ICON_KEYS)[number]

export const COLUMN_TYPES = ["andamento", "venda", "perdido", "opt_out"] as const
export type FunnelColumnType = (typeof COLUMN_TYPES)[number]

/** Chaves fixas das colunas de desfecho (uma de cada por empresa; sempre em uso). */
export const SALE_STAGE = "convertido"
export const LOST_STAGE = "perdido"
export const OPT_OUT_STAGE = "opt_out"
export const CLOSED_STAGES = [SALE_STAGE, LOST_STAGE, OPT_OUT_STAGE] as const
export const OUTCOME_KEYS = [LOST_STAGE, OPT_OUT_STAGE] as const

export const AUTOMATION_KEYS = ["entrada", "resposta", "primeiraCotacao"] as const
export type FunnelAutomationKey = (typeof AUTOMATION_KEYS)[number]

export const AUTOMATION_LABEL: Record<FunnelAutomationKey, string> = {
    entrada: "Entrada automática",
    resposta: "Resposta do cliente",
    primeiraCotacao: "Primeira cotação",
}

export interface FunnelColumnDto {
    key: string
    nome: string
    /** `#RRGGBB` (dado da empresa: vai para a tela por `style`). */
    cor: string
    icone: FunnelColumnIcon
    descricao: string
    tipo: FunnelColumnType
    /** Botão "+" e importação podem criar leads aqui. */
    permiteCriacao: boolean
    /** Entrar aqui vindo de uma coluna posterior cancela as cotações abertas (com confirmação). */
    cancelaCotacoes: boolean
    /** Entrar aqui manualmente sempre exige justificativa. */
    exigeJustificativa: boolean
}

export interface FunnelAutomations {
    /** Mensagem de número desconhecido e envio de campanha: o lead nasce aqui. */
    entrada: string
    /** Resposta do cliente (e "Vincular e converter"): da coluna de entrada para esta. `null` = desligada. */
    resposta: string | null
    /** Primeira cotação: das colunas de entrada ou resposta para esta. `null` = desligada. */
    primeiraCotacao: string | null
}

export interface FunnelBoardDto {
    colunas: FunnelColumnDto[]
    /** Colunas do kanban (andamento + venda), na ordem. Perdido e Opt-out ficam fora. */
    ordem: string[]
    automacoes: FunnelAutomations
}

const DEFAULT_RULES = { permiteCriacao: false, cancelaCotacoes: false, exigeJustificativa: false }

/** Quadro de fábrica: o funil de antes da ZC-29 (nomes, regras de `STAGE_RULE`, cores dos tokens `--color-stage-*`). */
export const DEFAULT_FUNNEL_COLUMNS: readonly FunnelColumnDto[] = [
    {
        key: "prospeccao",
        nome: "Prospecção",
        cor: "#A1A1AA",
        icone: "message-square",
        descricao: "Entra por mensagem de número desconhecido, criação manual ou importação. Vai para a coluna da resposta quando o cliente responde, ao vincular e converter o contato ou arrastando (sem resposta do cliente, com justificativa).",
        tipo: "andamento",
        permiteCriacao: true,
        cancelaCotacoes: true,
        exigeJustificativa: false,
    },
    {
        key: "lead",
        nome: "Lead",
        cor: "#7C3AED",
        icone: "user",
        descricao: "O cliente respondeu. Vai para a coluna da primeira cotação ao criar a primeira cotação ou arrastando, quando o vendedor reconhece interesse concreto (sem cotação, com justificativa).",
        tipo: "andamento",
        permiteCriacao: true,
        cancelaCotacoes: true,
        exigeJustificativa: false,
    },
    {
        key: "venda_quente",
        nome: "Venda quente",
        cor: "#EA580C",
        icone: "handshake",
        descricao:
            "Tem cotação ou interesse concreto (necessidade, quantidade ou pedido de preço). Os cards podem ser arrastados entre as etapas em qualquer direção; voltar etapa exige justificativa e cancela as cotações abertas, após confirmação.",
        tipo: "andamento",
        permiteCriacao: true,
        cancelaCotacoes: false,
        exigeJustificativa: false,
    },
    {
        key: SALE_STAGE,
        nome: "Convertido",
        cor: "#16A34A",
        icone: "circle-check",
        descricao:
            "Venda fechada, marcada manualmente. Exige cotação aberta (sem ela, o formulário de cotação abre ao soltar o card): o vendedor escolhe a cotação aceita e as demais são canceladas. Sair daqui é reabertura, com justificativa.",
        tipo: "venda",
        ...DEFAULT_RULES,
    },
    { key: LOST_STAGE, nome: "Perdido", cor: "#71717A", icone: "circle-x", descricao: "Encerrado com motivo. Pode ser reaberto como Lead, com justificativa.", tipo: "perdido", ...DEFAULT_RULES },
    { key: OPT_OUT_STAGE, nome: "Opt-out", cor: "#DC2626", icone: "ban", descricao: "O cliente pediu para não receber mensagens. Não volta ao funil por arraste.", tipo: "opt_out", ...DEFAULT_RULES },
]

export const DEFAULT_FUNNEL_ORDER: readonly string[] = ["prospeccao", "lead", "venda_quente", SALE_STAGE]

export const DEFAULT_FUNNEL_AUTOMATIONS: FunnelAutomations = { entrada: "prospeccao", resposta: "lead", primeiraCotacao: "venda_quente" }

export const DEFAULT_FUNNEL_BOARD: FunnelBoardDto = {
    colunas: DEFAULT_FUNNEL_COLUMNS.map((column) => ({ ...column })),
    ordem: [...DEFAULT_FUNNEL_ORDER],
    automacoes: { ...DEFAULT_FUNNEL_AUTOMATIONS },
}

/** Chave nova (como no Opex): `col-` + 12 hex. */
export function newColumnKey(random: () => string = () => crypto.randomUUID()): string {
    return `col-${random().replace(/-/g, "").slice(0, 12)}`
}

/** Etapa em andamento (conta para "um lead aberto por cliente"): tudo que não é desfecho. */
export const isOpenStage = (key: string): boolean => !(CLOSED_STAGES as readonly string[]).includes(key)

/**
 * Normaliza a ordem salva (Opex): tira chaves desconhecidas/repetidas e completa com as colunas que
 * faltam, no fim.
 */
export function normalizeLayout(order: readonly string[], keys: readonly string[]): string[] {
    const known = new Set(keys)
    const seen = new Set<string>()
    const result: string[] = []
    for (const key of order) {
        if (known.has(key) && !seen.has(key)) {
            seen.add(key)
            result.push(key)
        }
    }
    for (const key of keys) {
        if (!seen.has(key)) {
            seen.add(key)
            result.push(key)
        }
    }
    return result
}

/** Coloca `key` logo depois de `afterKey` (sem `afterKey`: no fim). */
export function placeColumnAfter(layout: readonly string[], key: string, afterKey?: string | null): string[] {
    const without = layout.filter((item) => item !== key)
    if (afterKey === undefined || afterKey === null) return [...without, key]
    const index = without.indexOf(afterKey)
    if (index === -1) return [...without, key]
    return [...without.slice(0, index + 1), key, ...without.slice(index + 1)]
}

/**
 * Nova ordem completa a partir da reordenação das colunas VISÍVEIS (algumas podem estar ocultas):
 * as posições ocupadas pelas visíveis recebem a nova sequência.
 */
export function mergeVisibleOrder(layout: readonly string[], visibleNewOrder: readonly string[]): string[] {
    const visible = new Set(visibleNewOrder)
    const queue = [...visibleNewOrder]
    return layout.map((key) => (visible.has(key) ? queue.shift()! : key))
}

export const columnOf = (board: FunnelBoardDto, key: string): FunnelColumnDto | undefined => board.colunas.find((column) => column.key === key)

/** Nome da coluna; coluna que já não existe mostra a própria chave (a tela nunca quebra). */
export const labelOf = (board: FunnelBoardDto | undefined, key: string): string => (board && columnOf(board, key)?.nome) || DEFAULT_FUNNEL_COLUMNS.find((column) => column.key === key)?.nome || key

export const colorOf = (board: FunnelBoardDto | undefined, key: string): string => (board && columnOf(board, key)?.cor) || DEFAULT_FUNNEL_COLUMNS.find((column) => column.key === key)?.cor || "#A1A1AA"

/** Coluna do kanban (andamento ou venda). */
export const isKanbanColumn = (board: FunnelBoardDto, key: string): boolean => {
    const column = columnOf(board, key)
    return Boolean(column && (column.tipo === "andamento" || column.tipo === "venda"))
}

export const isProgressColumn = (board: FunnelBoardDto, key: string): boolean => columnOf(board, key)?.tipo === "andamento"

/** Colunas do kanban na ordem do quadro. */
export function kanbanColumns(board: FunnelBoardDto): FunnelColumnDto[] {
    const kanban = board.colunas.filter((column) => column.tipo === "andamento" || column.tipo === "venda")
    const byKey = new Map(kanban.map((column) => [column.key, column]))
    return normalizeLayout(board.ordem, kanban.map((column) => column.key)).map((key) => byKey.get(key)!)
}

/** Perdido e Opt-out (painel de desfechos). */
export const outcomeColumns = (board: FunnelBoardDto): FunnelColumnDto[] => OUTCOME_KEYS.map((key) => columnOf(board, key)).filter((column): column is FunnelColumnDto => Boolean(column))

/** Colunas em que um lead pode nascer pelo "+" e pela importação. */
export const creatableColumns = (board: FunnelBoardDto): FunnelColumnDto[] => kanbanColumns(board).filter((column) => column.tipo === "andamento" && column.permiteCriacao)

/** Todas as colunas na ordem do funil: kanban e depois os desfechos. */
export const orderedColumns = (board: FunnelBoardDto): FunnelColumnDto[] => [...kanbanColumns(board), ...outcomeColumns(board)]

/** Posição da etapa na ordem do funil (desfechos depois do kanban; coluna desconhecida por último). */
export function stageIndex(board: FunnelBoardDto, key: string): number {
    const index = orderedColumns(board).findIndex((column) => column.key === key)
    return index === -1 ? Number.MAX_SAFE_INTEGER : index
}

/** Automações que apontam para a coluna. */
export const automationsOf = (board: FunnelBoardDto, key: string): FunnelAutomationKey[] => AUTOMATION_KEYS.filter((name) => board.automacoes[name] === key)

/** Em uso: coluna de desfecho/venda (papel fixo) ou alvo de alguma automação. Não pode ser excluída. */
export function columnUsage(board: FunnelBoardDto, key: string): { automacoes: FunnelAutomationKey[]; papel: Exclude<FunnelColumnType, "andamento"> | null } {
    const column = columnOf(board, key)
    return { automacoes: automationsOf(board, key), papel: column && column.tipo !== "andamento" ? column.tipo : null }
}

export const columnInUse = (board: FunnelBoardDto, key: string): boolean => {
    const usage = columnUsage(board, key)
    return usage.papel !== null || usage.automacoes.length > 0
}

/**
 * Automação que não avançaria na ordem do kanban (a regra de transição só move para a frente): a coluna da
 * resposta precisa vir depois da de entrada, e a da primeira cotação depois das duas. Devolve a mensagem
 * pt-BR do problema ou `null` quando a ordem atende.
 */
export function automationOrderIssue(board: FunnelBoardDto): string | null {
    const { entrada, resposta, primeiraCotacao } = board.automacoes
    const position = (key: string) => kanbanColumns(board).findIndex((column) => column.key === key)
    const name = (key: string) => labelOf(board, key)
    if (resposta && position(resposta) <= position(entrada)) {
        return `A coluna da resposta do cliente (${name(resposta)}) precisa ficar depois da coluna de entrada (${name(entrada)}) no kanban.`
    }
    if (primeiraCotacao && position(primeiraCotacao) <= position(entrada)) {
        return `A coluna da primeira cotação (${name(primeiraCotacao)}) precisa ficar depois da coluna de entrada (${name(entrada)}) no kanban.`
    }
    if (primeiraCotacao && resposta && primeiraCotacao !== resposta && position(primeiraCotacao) < position(resposta)) {
        return `A coluna da primeira cotação (${name(primeiraCotacao)}) precisa ficar depois da coluna da resposta do cliente (${name(resposta)}) no kanban.`
    }
    return null
}

/** Coluna em que um lead perdido é reaberto: a da resposta do cliente; sem ela, a de entrada. */
export const reopenStage = (board: FunnelBoardDto): string => board.automacoes.resposta ?? board.automacoes.entrada

/** Coluna em que nasce o lead de um cliente cadastrado que mandou mensagem (ele já respondeu). */
export const repliedEntryStage = (board: FunnelBoardDto): string => board.automacoes.resposta ?? board.automacoes.entrada

/** Colunas em que o Agente Atendente atua e monta cotação (antes da primeira cotação): entrada e resposta. */
export const agentStages = (board: FunnelBoardDto): string[] => [board.automacoes.entrada, ...(board.automacoes.resposta ? [board.automacoes.resposta] : [])]

/** Mover de `from` para `to` volta no kanban (entre colunas de andamento ou vindo de um desfecho). */
export const movesBack = (board: FunnelBoardDto, from: string, to: string): boolean => stageIndex(board, to) < stageIndex(board, from)

/** O movimento cancela as cotações abertas: o destino tem a regra e fica antes da origem. */
export const cancelsQuotesOnMove = (board: FunnelBoardDto, from: string, to: string): boolean => {
    const target = columnOf(board, to)
    return Boolean(target && target.tipo === "andamento" && target.cancelaCotacoes && from !== to && movesBack(board, from, to))
}

/** Coluna em que uma reabertura manual entra: Perdido vai para a coluna da resposta (sem ela, a de
 * entrada); a Venda volta para a última coluna de andamento antes dela. */
export function reopenTarget(board: FunnelBoardDto, from: string): string {
    if (from !== SALE_STAGE) return reopenStage(board)
    const kanban = kanbanColumns(board)
    const index = kanban.findIndex((column) => column.key === from)
    const before = kanban.slice(0, index === -1 ? kanban.length : index).filter((column) => column.tipo === "andamento")
    return before.at(-1)?.key ?? board.automacoes.entrada
}

/** Próxima coluna do kanban depois de `key` (atalho "Mover para…" da ficha). */
export function nextKanbanColumn(board: FunnelBoardDto, key: string): FunnelColumnDto | null {
    const columns = kanbanColumns(board)
    const index = columns.findIndex((column) => column.key === key)
    return index === -1 ? null : (columns[index + 1] ?? null)
}
