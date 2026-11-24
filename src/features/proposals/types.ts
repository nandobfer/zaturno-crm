import type { CategoryArticle, ProposalResponseStatus, ProposalResultOrigin, ProposalSendKind, ProposalSendStatus, ProposalStatus } from "./constants"

/** DTOs das propostas e dos modelos (formato JSON das rotas). */

/** Categoria dos modelos (RN-036): nome no plural, título do documento e artigo. */
export interface ProposalCategoryDto {
    id: string
    nome: string
    titulo: string
    artigo: CategoryArticle
    ordem: number
    /** Modelos na categoria (excluir só vazia). */
    modelos: number
}

export interface ProposalCategoryListDto {
    categorias: ProposalCategoryDto[]
    /** Criar, renomear e excluir exige editar modelos com escopo global (RN-037). */
    podeGerenciar: boolean
}

/** Categoria congelada na proposta (título do PDF, do arquivo e concordância). */
export interface ProposalCategorySnapshotDto {
    nome: string
    titulo: string
    artigo: CategoryArticle
}

export interface ProposalTemplateDto {
    id: string
    nome: string
    categoryId: string
    categoria: ProposalCategorySnapshotDto & { ordem: number }
    /** `null` = todas as filiais. */
    filialId: string | null
    filialNome: string | null
    texto: string
    imagemUrl: string | null
    /** Quem vê pode editar este modelo (permissão + filial no escopo; "todas" exige escopo global). */
    editavel: boolean
    atualizadoEm: string | null
    atualizadoPor: string | null
}

export interface ProposalTemplateListDto {
    templates: ProposalTemplateDto[]
    /** Filiais em que a pessoa pode criar modelos (`null` na lista = "Todas as filiais"). */
    filiaisEditaveis: Array<{ id: string | null; nome: string }>
}

export interface ProposalItemDto {
    descricao: string
    unidade: string
    quantidade: number
    precoTabela: number | null
    precoUnitario: number
    subtotal: number
    ofertaNome: string | null
    /** Parcelado por unidade congelado na emissão (#267); ausente = só à vista. */
    condicoes?: string | null
}

export interface ProposalSendDto {
    id: string
    contatoNome: string
    telefone: string
    tipo: ProposalSendKind
    status: ProposalSendStatus
    conversationId: string
    em: string
    userNome: string | null
}

export interface ProposalDto {
    id: string
    quoteId: string
    numero: string
    versao: number
    templateNome: string
    categoria: ProposalCategorySnapshotDto
    status: ProposalStatus
    substituida: boolean
    /** A cotação de origem foi cancelada: a proposta não é mais enviada. */
    cancelada: boolean
    /** Validade já passou (calculado na leitura). */
    vencida: boolean
    /** Versão mais recente de uma cotação aberta que mudou depois da geração (calculado). */
    desatualizada: boolean
    /** Versão mais recente da cotação (as demais ficam substituídas). */
    atual: boolean
    /** Cotação de origem ainda aberta (nova versão depende disso). */
    cotacaoAberta: boolean
    resposta: { situacao: ProposalResponseStatus; origem: ProposalResultOrigin | null; motivo: string | null; em: string | null; por: string | null }
    total: number
    economia: number
    validaAte: string
    fileName: string
    envios: ProposalSendDto[]
    criadaEm: string
    criadaPor: string | null
}

/**
 * Causa do cancelamento de uma cotação (e das propostas ligadas) no histórico do cliente.
 * `por`/`etapa` faltam em cancelamentos antigos; `cotacaoAceita` (conversão) só vem quando a cotação
 * aceita está no escopo de cotações de quem vê.
 */
export interface DocumentCancellationDto {
    /** `null` em dados antigos sem a origem gravada. */
    origem: "manual" | "conversao" | "volta_etapa" | null
    em: string
    por: string | null
    etapa: string | null
    cotacaoAceita: string | null
}

/** Situação da cotação no histórico: aberta, aceita, aberta de lead Perdido, cancelada. */
export type ClientQuoteSituation = "aguardando" | "aprovada" | "reprovada" | "cancelada"

/** Campos da tabela do histórico do cliente, comuns a cotações e propostas. */
export interface ClientDocumentRowFields {
    /** Agrupa as versões de uma proposta (`proposta:{quoteId}`); cotação: `cotacao:{id}`. */
    documentoKey: string
    /** Cotação: filial da venda (antigas: a do cliente). Proposta: filial gravada nela. */
    filialNome: string | null
    /** Último envio com sucesso ou em andamento; `null` = nunca enviado. */
    enviadaEm: string | null
    /** Proposta: validade. Cotação: validade do último envio (sem envio, `null`). */
    vencimento: string | null
    /** Quem fez o último envio; sem envio, quem criou ("Agente Vendedor" quando foi o agente). */
    responsavelNome: string | null
    naoEnviada: boolean
}

/** Cotação no histórico da página do cliente (`quotes.view`). */
export interface ClientQuoteDto extends ClientDocumentRowFields {
    tipo: "cotacao"
    id: string
    leadId: string
    /** "COT-000001" (cotações antigas sem código: o rótulo de `quoteLabel`). */
    codigo: string
    situacao: ClientQuoteSituation
    /** Lead Perdido: o motivo da perda (situação Reprovada). */
    motivoPerda: string | null
    montadaPeloAgente: boolean
    /** Na aceita, só os itens que o cliente levou. */
    total: number
    itens: number
    /** Último envio que chegou (ou está chegando) ao cliente: o PDF dele é o que o cliente recebeu. */
    ultimoEnvio: { id: string; status: ProposalSendStatus; contatoNome: string; em: string } | null
    criadaEm: string
    /** Nome de quem criou; "Agente Vendedor" na cotação do agente; `null` = desconhecido. */
    criadaPor: string | null
    cancelamento: DocumentCancellationDto | null
}

/** Proposta no histórico da página do cliente: o lead de origem leva às ações (PDF e resultado). */
export interface ClientProposalDto extends ProposalDto, ClientDocumentRowFields {
    tipo: "proposta"
    leadId: string
    /** Proposta cancelada: a cotação de origem (código) e a causa do cancelamento dela. */
    cancelamento: (DocumentCancellationDto & { cotacao: string }) | null
}

export type ClientDocumentDto = ClientQuoteDto | ClientProposalDto

/** Preço de um item que muda na nova versão de uma proposta vencida (RN-019, TEL-008). */
export interface ProposalPriceChangeDto {
    itemId: string
    descricao: string
    precoAnterior: number
    precoNovo: number
    motivo: string
}

export interface ProposalRevalidationDto {
    /** A versão atual da cotação está vencida: a nova versão revalida os preços. */
    revalidar: boolean
    alteracoes: ProposalPriceChangeDto[]
    totalAnterior: number
    totalNovo: number
}

/** Contato do cliente para o envio, com o estado da janela de 24 h da conversa dele. */
export interface ProposalRecipientDto {
    contactId: string
    nome: string
    celular: string
    principal: boolean
    /** Sem WhatsApp válido, em opt-out ou sem número de envio: não recebe. */
    bloqueio: string | null
    /** `null` = sem conversa ou janela fechada (só template). */
    janelaExpiraEm: string | null
    /** Número de WhatsApp pelo qual o documento sai (os templates são os da WABA dele, ZC-37). */
    whatsappNumberId?: string | null
}

/** Valores das variáveis para a prévia (o servidor recalcula ao emitir). */
export interface ProposalPreviewContextDto {
    empresaNome: string
    filialNome: string
    clienteNome: string
    clienteNomeFantasia: string | null
    clienteDocumento: string
    clienteCidade: string
    clienteUf: string
    /** Vendedor do cliente (`{{responsavel.vendedor}}`). */
    responsavelNome: string | null
    vendedorNome: string
    vendedorTelefone: string
    vendedorEmail: string
    /** Nome do contato principal (vale `{{contato.nome}}` até escolher a quem enviar). */
    contatoPrincipalNome: string
}
