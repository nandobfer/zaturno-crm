/** Constantes das propostas e dos modelos de proposta (sem dependência do Mongoose). */

/**
 * Situação de entrega da proposta: só avança (emitida → enviada → entregue → lida), puxada pelos
 * envios no WhatsApp. "Substituída" é à parte (`substituidaEm`): a versão mais nova da mesma
 * cotação a substitui, e a antiga continua guardada como foi enviada.
 */
export const PROPOSAL_STATUSES = ["emitida", "enviada", "entregue", "lida"] as const
export type ProposalStatus = (typeof PROPOSAL_STATUSES)[number]

export const PROPOSAL_STATUS_RANK: Record<ProposalStatus, number> = { emitida: 0, enviada: 1, entregue: 2, lida: 3 }

export const PROPOSAL_STATUS_LABEL: Record<ProposalStatus, string> = {
    emitida: "Emitida",
    enviada: "Enviada",
    entregue: "Entregue",
    lida: "Lida",
}

/** Status de cada envio (espelha a mensagem da conversa). */
export const PROPOSAL_SEND_STATUSES = ["enviando", "enviada", "entregue", "lida", "falha"] as const
export type ProposalSendStatus = (typeof PROPOSAL_SEND_STATUSES)[number]

/**
 * Resultado da proposta registrado pelo vendedor (RN-022): aguardando o cliente, aprovada ou
 * reprovada (com motivo). `aceita`/`recusada` são os valores antigos, lidos como aprovada/reprovada.
 */
export const PROPOSAL_RESPONSE_STATUSES = ["sem_resposta", "aprovada", "reprovada"] as const
export type ProposalResponseStatus = (typeof PROPOSAL_RESPONSE_STATUSES)[number]
export const LEGACY_RESPONSE_STATUS: Record<string, ProposalResponseStatus> = { aceita: "aprovada", recusada: "reprovada" }

/** Normaliza o resultado gravado (inclui os valores antigos). */
export const responseStatusOf = (value: string | null | undefined): ProposalResponseStatus =>
    value ? (LEGACY_RESPONSE_STATUS[value] ?? ((PROPOSAL_RESPONSE_STATUSES as readonly string[]).includes(value) ? (value as ProposalResponseStatus) : "sem_resposta")) : "sem_resposta"

/** Quem registrou o resultado: o vendedor (manual) ou o funil (conversão ou perda do lead). */
export const PROPOSAL_RESULT_ORIGINS = ["manual", "funil"] as const
export type ProposalResultOrigin = (typeof PROPOSAL_RESULT_ORIGINS)[number]

/**
 * Selos da proposta (além da situação de entrega). Substituída e Cancelada encerram a versão;
 * Vencida e Desatualizada são calculadas; Aprovada e Reprovada vêm do resultado.
 */
export const PROPOSAL_FLAGS = ["substituida", "cancelada", "vencida", "desatualizada", "aprovada", "reprovada"] as const
export type ProposalFlag = (typeof PROPOSAL_FLAGS)[number]

/** Rótulos no feminino ("a proposta"); `inGender` passa ao masculino ("o orçamento"). */
export const PROPOSAL_FLAG_LABEL: Record<ProposalFlag, string> = {
    substituida: "Substituída",
    cancelada: "Cancelada",
    vencida: "Vencida",
    desatualizada: "Desatualizada",
    aprovada: "Aprovada",
    reprovada: "Reprovada",
}

/** Artigo da categoria do modelo: define o gênero dos selos e das mensagens (RN-039). */
export const CATEGORY_ARTICLES = ["a", "o"] as const
export type CategoryArticle = (typeof CATEGORY_ARTICLES)[number]

/** "Enviada" → "Enviado" com artigo "o" ("Entregue" e "Aguardando cliente" não mudam). */
export const inGender = (feminine: string, artigo: CategoryArticle) => (artigo === "o" && /a$/.test(feminine) ? `${feminine.slice(0, -1)}o` : feminine)

/** Categoria padrão de toda empresa (RN-036). */
export const DEFAULT_CATEGORY = { nome: "Propostas", titulo: "Proposta", artigo: "a" as CategoryArticle }

/** Mensagem que acompanha o PDF com a janela de 24 h aberta (RN-029). */
export const PROPOSAL_CAPTION_MAX = 1024

export const PROPOSAL_SEND_KINDS = ["documento", "template"] as const
export type ProposalSendKind = (typeof PROPOSAL_SEND_KINDS)[number]

/** Variáveis do texto do modelo (`{{chave}}`). `itens` numa linha sozinha vira a tabela. */
export const PROPOSAL_VARIABLES = [
    { key: "contato.nome", label: "Nome do contato" },
    { key: "contato.primeiroNome", label: "Primeiro nome do contato" },
    { key: "responsavel.vendedor", label: "Vendedor do cliente" },
    { key: "cliente.nome", label: "Razão social do cliente" },
    { key: "cliente.nomeFantasia", label: "Nome fantasia do cliente" },
    { key: "cliente.documento", label: "CNPJ/CPF do cliente" },
    { key: "cliente.cidade", label: "Cidade do cliente" },
    { key: "cliente.uf", label: "UF do cliente" },
    { key: "empresa.nome", label: "Nome da empresa" },
    { key: "filial.nome", label: "Filial do cliente" },
    { key: "vendedor.nome", label: "Quem gera a proposta" },
    { key: "vendedor.telefone", label: "Telefone de quem gera" },
    { key: "vendedor.email", label: "E-mail de quem gera" },
    { key: "proposta.numero", label: "Número da proposta" },
    { key: "itens", label: "Tabela de itens da cotação" },
    { key: "total", label: "Valor total" },
    { key: "economia", label: "Frase da economia com ofertas" },
    { key: "pagamento", label: "Condições de pagamento" },
    { key: "validade", label: "Data de validade" },
    { key: "data", label: "Data de emissão" },
] as const
export type ProposalVariableKey = (typeof PROPOSAL_VARIABLES)[number]["key"]

export const ITEMS_TOKEN = "{{itens}}"

/** Texto inicial de um modelo novo. */
export const DEFAULT_PROPOSAL_TEXT = [
    "Olá, {{contato.nome}}!",
    "",
    "Conforme conversamos, segue a proposta da {{empresa.nome}} ({{filial.nome}}) para {{cliente.nome}}.",
    "",
    ITEMS_TOKEN,
    "",
    "Valor total: {{total}}",
    "{{economia}}",
    "",
    "Pagamento: {{pagamento}}",
    "Proposta válida até {{validade}}.",
    "",
    "Qualquer dúvida, é só responder por aqui no WhatsApp.",
    "{{vendedor.nome}} · {{vendedor.telefone}}",
].join("\n")

/** Imagem do topo do modelo: PNG/JPG até 2 MB (proporção sugerida 3,2:1, ex.: 1600 × 500 px). */
export const PROPOSAL_IMAGE_TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg" }
export const PROPOSAL_IMAGE_MAX_BYTES = 2 * 1024 * 1024

/** Evento de tempo real (canais da empresa) quando os modelos mudam. */
export const PROPOSAL_TEMPLATES_EVENT = "proposal-templates-updated"
