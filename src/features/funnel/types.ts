import type { Discount } from "@/features/offers/constants"
import type { LeadEventPath, LeadEventType, LeadStage, QuoteStatus } from "./constants"

/** DTOs do funil (formato JSON das rotas `/api/{slug}/leads`). */

export interface LeadCardDto {
    id: string
    /** `null` = lead sem cliente (contato não identificado ou lead temporário). */
    clientId: string | null
    contactId: string | null
    /** Razão social do cliente; sem cliente, o nome do contato. */
    razaoSocial: string
    /** Tags de perfil de compra do cliente (vazio sem cliente). */
    tags: import("@/features/clients/constants").PurchaseTag[]
    /** Celular do contato (só para lead sem cliente). */
    celular: string | null
    semCliente: boolean
    etapa: LeadStage
    ordem: number
    /** Interesse efetivo (regra aplicada na exibição). */
    interesse: number
    /** Valor da cotação (a partir de Venda quente); em Convertido, a cotação aceita. */
    valorCotacao: number | null
    /** Há cotação aberta (requisito para mover para Convertido). */
    temCotacaoAberta: boolean
    /** Cotação aberta montada pelo Agente Vendedor (selo "Montada pelo agente"). */
    cotacaoDoAgente?: boolean
    /** O cliente já respondeu (`respondeuEm`): mover para Lead coincide com a automação. */
    respondeu: boolean
    responsavelId: string | null
    responsavelNome: string | null
    conversationId: string | null
    filialId: string | null
    campanhaOrigemId: string | null
    campanhaEncerrada: boolean
    motivoPerda: string | null
    ultimaMovimentacaoEm: string
    /** Documento (CPF/CNPJ, só dígitos) do cliente; `null` sem cliente ou sem documento. */
    documento: string | null
    cidade: string | null
    uf: string | null
    /**
     * Telefone do contato principal do cliente (celular, senão fixo). `null` sem cliente (o lead sem
     * cliente usa `celular`) ou sem `clients.view` (dado de contato do módulo de clientes).
     */
    telefone: string | null
    campanhaNome: string | null
    /** Conversa mais recente do cliente (ou do contato sem cliente): última mensagem e fim da janela de 24 h. */
    ultimaMensagemEm: string | null
    janelaExpiraEm: string | null
    /**
     * Campos personalizados do cliente com o uso "Card do funil" que a pessoa pode ver, só os que têm
     * valor (ZC-46). Sem cliente, vazio.
     */
    camposFunil: import("@/features/custom-fields/types").CustomFieldValues
    /** Lead trazido pelo Agente Garimpeiro (ZC-50): só esses mostram "Desqualificar"; ausente nos demais. */
    garimpagem?: import("@/features/garimpeiro/types").LeadGarimpagemDto | null
    /** Selo da origem publicitária (ZC-93); ausente sem `marketing.view` ou em lead que nunca passou pelo Marketing. */
    origemMarketing?: import("@/features/marketing/types").LeadOriginBadgeDto | null
}

/** Linha da visão Lista: o card + o que a lista compara e ordena. */
export interface LeadRowDto extends LeadCardDto {
    filialNome: string | null
    /** Cotações abertas: soma, validade mais próxima e selo do agente; `null` = sem cotação aberta. */
    cotacao: {
        valor: number
        validaAte: string | null
        origemValidade: "envio" | "oferta" | null
        situacao: import("./utils/lead-table").QuoteValiditySituation | null
        doAgente: boolean
    } | null
    /** Última mudança de etapa OU de responsável. */
    ultimaAlteracaoEm: string
    /** Dias na etapa atual sem movimentação. */
    diasParado: number
    janelaAberta: boolean
    /** Cotação não fechada mais recente; `extras` = as outras ("+N"). `null` = nenhuma ou coluna não pedida. */
    cotacaoNaoFechada: {
        valor: number
        enviadaEm: string
        situacao: "perdida" | "vencida"
        /** Motivo da perda (só nas Perdidas). */
        motivo: string | null
        extras: number
    } | null
    /** Campos personalizados pedidos (só os que a pessoa pode ver). */
    campos: import("@/features/custom-fields/types").CustomFieldValues
}

/** Lead que ficou de fora de uma ação em lote, com o motivo. */
export interface BulkSkippedDto {
    leadId: string
    nome: string
    motivo: string
}

export interface BulkResultDto {
    total: number
    aplicados: number
    ignorados: BulkSkippedDto[]
}

export interface BulkPreviewDto {
    total: number
    /** Leads da seleção com cotação aberta (voltar etapa cancela essas cotações). */
    comCotacaoAberta: number
}

export interface FunnelColumnDto {
    cards: LeadCardDto[]
    total: number
    /** Soma das cotações da coluna (abertas nas colunas em andamento; a aceita na Venda). */
    emCotacao: number
}

export interface FunnelDto {
    /** Colunas do kanban da empresa, pela chave (a ordem vem do quadro, `useFunnelBoard`). */
    colunas: Record<LeadStage, FunnelColumnDto>
    desfechos: { perdido: LeadCardDto[]; opt_out: LeadCardDto[] }
    /**
     * Definições dos campos do card (`usos.funil`) que a pessoa pode ver, na ordem da tela de campos (ZC-46):
     * rótulo e tipo para formatar `camposFunil`. Vêm com o quadro (mesma permissão dos valores).
     */
    camposCard?: FunnelCardFieldDto[]
}

export type FunnelCardFieldDto = Pick<import("@/features/custom-fields/types").CustomFieldDto, "chave" | "rotulo" | "tipo" | "colunaFonte">

export interface LeadEventDto {
    id: string
    tipo: LeadEventType
    de: string | null
    para: string | null
    caminho: LeadEventPath
    userId: string | null
    userNome: string | null
    /** Texto do movimento manual fora da categorização automática. */
    justificativa: string | null
    em: string
}

export interface QuoteItemDto {
    id: string
    /** `null` em itens gravados antes da cotação aberta. */
    productId: string | null
    /** Oferta pela qual o item entrou (`null` = preço de tabela). */
    offerId: string | null
    ofertaNome: string | null
    descricao: string
    unidade: string
    quantidade: number
    /** Preço de tabela na inclusão (`null` em itens antigos). */
    precoTabela: number | null
    /** Preço mínimo do item (o preço de entrada congelado). Itens antigos: o próprio preço. */
    pisoPreco: number
    precoUnitario: number
    subtotal: number
    /** Fim da vigência da oferta do item (`null` = sem oferta ou indeterminada). */
    ofertaFim: string | null
    /** A oferta do item já encerrou: gerar e enviar ficam bloqueados até atualizar ou remover. */
    ofertaEncerrada: boolean
    /** UF do preço congelado (`"*"` = Todas as UFs); `null` em cotações antigas. */
    uf: string | null
    /** `false` = alternativa que o cliente não levou na conversão (fora do total da aceita). */
    aceito: boolean
}

/** Envio direto da cotação (RN-048): cada um com o PDF daquele momento. */
export interface QuoteSendDto {
    id: string
    contatoNome: string
    telefone: string
    tipo: "documento" | "template"
    status: "enviando" | "enviada" | "entregue" | "lida" | "falha"
    conversationId: string
    em: string
    userNome: string | null
    prazoDias: number | null
    validaAte: string | null
    observacao: string
    total: number
    fileName: string
}

export interface QuoteDto {
    /** Selo "Montada pelo agente" (cotação criada pelo Agente Vendedor na passagem). */
    montadaPeloAgente?: boolean
    id: string
    leadId: string
    /** "COT-000045" (`null` só em cotações antigas antes da migração). */
    codigo: string | null
    status: QuoteStatus
    /** Filial que vende (a UF do preço); `null` em cotações antigas ou sem filial. */
    filialVenda: { id: string; nome: string; uf: string } | null
    itens: QuoteItemDto[]
    total: number
    /** Diferença entre o preço de tabela e o cotado (só dos itens que guardam o de tabela). */
    economia: number
    criadaEm: string
    /** Última mudança dos itens (base do aviso "Desatualizada" das propostas). */
    itensAlteradosEm: string
    canceladaEm: string | null
    /** Propostas (todas as versões) geradas a partir desta cotação. */
    propostas: number
    /** Fim da oferta que termina primeiro: a cotação e a proposta só valem até ele (D3). */
    ofertaValidaAte: string | null
    /** Itens com oferta já encerrada (bloqueiam gerar e enviar). */
    ofertasEncerradas: number
    envios: QuoteSendDto[]
    /** Itens alterados depois do último envio (MSG-052). */
    alteradaDepoisDoEnvio: boolean
}

/** Alerta de limite de crédito de uma cotação aberta (RN-013). Não bloqueia nada. */
export type QuoteCreditAlert =
    | { tipo: "acima"; excedente: number | null; limite: number | null }
    | { tipo: "sem_limite" }
    | { tipo: "nao_informado" }

export interface QuoteCreditDto {
    /** `false` sem painel de crédito na fonte dos clientes: nenhum alerta. */
    disponivel: boolean
    /** Por cotação aberta; sem entrada = dentro do limite. */
    alertas: Record<string, QuoteCreditAlert>
    /** Avaliação do `total` informado na consulta (editor); `null` = dentro do limite ou não pedido. */
    avaliacao: QuoteCreditAlert | null
}

/** Produto ativo para a cotação, com a melhor oferta cotável para a filial do cliente. */
export interface QuoteCatalogItemDto {
    productId: string
    sku: string
    nome: string
    unidade: string
    imagemUrl: string | null
    precoTabela: number
    /** Preço com que o item entra agora (da oferta, se houver). */
    preco: number
    oferta: { id: string; nome: string; desconto: Discount } | null
}

/** Catálogo da cotação: produtos com o preço da UF da filial da venda (`null` = Todas as UFs). */
export interface QuoteCatalogDto {
    filialVenda: { id: string; nome: string; uf: string } | null
    produtos: QuoteCatalogItemDto[]
}

/** "Atualizar preços" dos itens com oferta encerrada (D3): antes e depois de cada item. */
export interface QuoteRepriceDto {
    alteracoes: Array<{ itemId: string; descricao: string; precoAnterior: number; precoNovo: number; motivo: string }>
    /** Itens cujo produto ficou inativo: sem preço vigente, só remover. */
    semPreco: Array<{ itemId: string; descricao: string }>
    totalAnterior: number
    totalNovo: number
}

/** Item da cotação como sai no documento (PDF e prévia em tela). */
export interface QuoteDocumentItemDto {
    descricao: string
    unidade: string
    quantidade: number
    precoTabela: number | null
    precoUnitario: number
    subtotal: number
    ofertaNome: string | null
    /** Parcelado por unidade ("2x de R$ 721,00 · 6x de R$ 255,00", #267); ausente = só à vista. */
    condicoes?: string | null
}

/**
 * Conteúdo da cotação como o cliente recebe no PDF (`QuoteDocument`), para a prévia em tela
 * (`QuotePreview`). Datas e validade já formatadas pelo servidor.
 */
export interface QuotePreviewDto {
    codigo: string
    geradaEm: string
    empresaNome: string
    logoUrl: string | null
    filialNome: string
    /** UF dos preços ("Todas as UFs"); `null` em cotações antigas. */
    precosUf: string | null
    clienteNome: string
    clienteDocumento: string
    contatoNome: string
    itens: QuoteDocumentItemDto[]
    total: number
    economia: number
    validade: string | null
    observacao: string
    vendedor: { nome: string; telefone: string; email: string }
}
