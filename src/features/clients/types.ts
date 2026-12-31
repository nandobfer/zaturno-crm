import type { CustomFieldValues } from "@/features/custom-fields/types"
import type { PurchaseProfile, PurchaseStatus, PurchaseTag, PurchaseWindow } from "./constants"
/** DTOs de clientes, contatos e memórias (formato JSON das rotas `/api/{slug}/clients`). */

export type OptOutMotivo = "descadastro" | "consentimento" | "manual"

export interface ContactDto {
    id: string
    clientId: string | null
    nome: string
    cargo: string
    celular: string | null
    whatsappValido: boolean
    /** Telefone fixo (sem WhatsApp), E.164 sem o 9 inserido no celular. */
    telefone: string | null
    principal: boolean
    origem: "cadastro" | "importacao" | "inbound_desconhecido" | "fonte" | "formulario"
    filialId: string | null
    /** Nome da fonte dona quando o contato veio dela: celular e fixo travados ("corrija no {fonte}"). */
    fonte: string | null
    /** Conversa deste contato que a pessoa vê (permissão e escopo); `null`: sem conversa ou fora do alcance. Só na ficha. */
    conversaId: string | null
}

export interface ClientListItemDto {
    id: string
    /** Campos personalizados: na lista, só os marcados como coluna; na ficha, todos os que a pessoa vê. */
    campos: CustomFieldValues
    /** `null` = cliente cadastrado sem CNPJ/CPF (ZC-43). */
    documento: string | null
    razaoSocial: string
    /** `razaoSocial` é a cópia do nome fantasia (PJ cadastrada sem razão social, ZC-43): a edição abre a Razão social vazia. */
    razaoSocialDaFantasia: boolean
    nomeFantasia: string | null
    cidade: string
    uf: string
    /** Gravado no cadastro (ZC-43); nos registros antigos, deduzido do documento (CPF → pessoa física, CNPJ → jurídica). */
    tipoPessoa: "pf" | "pj"
    /** `null` quando a empresa não possui filiais. */
    filialId: string | null
    filialNome: string | null
    vendedorId: string | null
    vendedorNome: string | null
    optOut: { em: string; motivo: OptOutMotivo } | null
    contatoPrincipal: { nome: string; celular: string | null; whatsappValido: boolean; telefone: string | null } | null
    /** Última compra conhecida (vem do ERP). */
    ultimaCompraEm: string | null
    situacaoCompra: ClientPurchaseStatusDto
    /** Tags de perfil de compra em vigor (calculadas na hora, pela configuração da empresa). */
    tags: PurchaseTag[]
    /** Cliente da fonte de dados (ex.: API de entrada): os campos da fonte ficam somente leitura ("vem do {fonte}"). */
    externo: { fonte: string; sincronizadoEm: string } | null
    /** Selo do Agente Classificador (classe, nota e recompra); `null` com ele desligado. */
    classificador?: import("@/features/classificador/types").ClientClassificadorBadgeDto | null
    /** Importância do cliente e o faturamento de 12 meses (issue #87). */
    importancia: import("@/features/client-importance/types").ClientImportanceDto
}

/** Situação de compra calculada na hora, com a regra que valeu (a da filial do cliente ou a da empresa). */
export interface ClientPurchaseStatusDto extends PurchaseWindow {
    status: PurchaseStatus
    /** Nome da filial quando a regra é dela; `null` = regra da empresa. */
    filial: string | null
}

/** Card "Situação de compra" da aba "Ficha do cliente": regra da empresa e a de cada filial ativa. */
export interface PurchaseStatusSettingsDto {
    padrao: PurchaseWindow
    /** Regra da empresa em vigor (a configurada ou o padrão). */
    empresa: PurchaseWindow
    filiais: Array<{ id: string; codigo: string; nome: string; regra: PurchaseWindow | null }>
}

export interface PurchaseProfileSettingsDto {
    padrao: PurchaseProfile
    /** Configuração da empresa em vigor (a gravada ou o padrão). */
    empresa: PurchaseProfile
}

export interface MemoryDto {
    id: string
    texto: string
    ativa: boolean
    arquivadaEm: string | null
    criadaEm: string
    autor: string
}

export interface ClientAddressDto {
    logradouro: string
    complemento: string
    bairro: string
    cep: string
}

export interface ClientDetailDto extends ClientListItemDto {
    /** E-mail e endereço do cadastro no ERP (cliente sincronizado; os demais, `null`). */
    email: string | null
    endereco: ClientAddressDto | null
    /** Última troca manual de filial (quem, quando e o motivo); `null` = nunca trocada à mão. */
    filialAlteracao: { em: string; por: string | null; motivo: string } | null
    /** Histórico da carteira (issue #86): um período por dono, do mais recente ao mais antigo. */
    carteiraHistorico: ClientPortfolioPeriodDto[]
    contatos: ContactDto[]
    memorias: MemoryDto[]
    /** Valores dos campos personalizados (`{ chave: valor }`; as definições vêm de `/clients/custom-fields`). */
    campos: CustomFieldValues
}

/**
 * Conversa da ficha (conversa mais recente e situação da janela de 24 h). As mensagens vêm da
 * linha do tempo do Atendimento, carregada pelo card.
 */
export interface ConversationPreviewDto {
    conversationId: string
    janelaExpiraEm: string | null
    responsavelNome: string | null
}

/** Resposta da troca de filial (`PATCH /clients/{id}/branch`). */
export interface ClientBranchChangeResult {
    id: string
    filialId: string
    filialNome: string
}

/**
 * Um período do Histórico da carteira: o dono (`null` = Bolsão), desde (`null` = antes do histórico),
 * até (`null` = atual), o evento que o tornou dono e o que encerrou o período.
 */
export interface ClientPortfolioPeriodDto {
    id: string
    dono: { id: string; nome: string } | null
    desde: string | null
    ate: string | null
    entrada: string | null
    saida: string | null
}

/** Uma entrada do "Histórico de alterações" do cliente (troca de filial, dados, opt-out, contatos). */
export interface ClientHistoryEntryDto {
    id: string
    em: string
    /** Quem fez (`null` = sistema ou usuário removido). */
    por: string | null
    titulo: string
    alteracoes: { campo: string; de: string | null; para: string | null }[]
    /** Motivo informado (troca de filial). */
    motivo: string | null
}

/** Ficha completa: cadastro + lead + prévia da conversa. */
export interface ClientProfileDto extends ClientDetailDto {
    lead: import("@/features/funnel/types").LeadCardDto | null
    conversa: ConversationPreviewDto | null
}

export interface ClientListResponse {
    items: ClientListItemDto[]
    nextCursor: string | null
    total: number
    /** Fonte dos clientes da empresa e a última sincronização concluída (`null` = sem fonte). */
    fonteClientes: { nome: string; sincronizadoEm: string | null } | null
    /** Alguma regra da situação de compra (empresa ou filial) usa a faixa "Em risco"; sem nenhuma, a opção sai do filtro. */
    faixaEmRisco: boolean
    /** Tags de perfil de compra ligadas pela empresa (opções do filtro "Perfil de compra"). */
    tagsAtivas: PurchaseTag[]
}

/** Um cliente do Bolsão (issue #50): sem dono, com o motivo, o tempo no Bolsão e a conversa esperando. */
export interface ClientBolsaoItemDto {
    id: string
    razaoSocial: string
    nomeFantasia: string | null
    cidade: string
    uf: string
    filialId: string | null
    filialNome: string | null
    situacaoCompra: ClientPurchaseStatusDto
    /** Última compra do ERP (ISO), para a dica do selo da situação. */
    ultimaCompraEm: string | null
    motivo: import("./utils/client-bolsao").ClientBolsaoMotivo
    /** Texto pronto: "Devolvido por {nome}", "Nunca teve dono"… */
    motivoTexto: string
    /** Desde quando está no Bolsão (ISO). */
    desde: string
    /** Conversa do cliente no Bolsão do Atendimento (a mais antiga), para o selo e o "Assumir". */
    conversaEsperando: { id: string; desde: string } | null
    /** "Pedido por {nome} em análise" (issue #88): pedido de carteira aguardando aprovação. */
    pedido: { solicitanteId: string; solicitanteNome: string } | null
}

export interface ClientBolsaoResponse {
    items: ClientBolsaoItemDto[]
    total: number
    /** Próxima página (`offset`); `null` no fim. */
    nextOffset: number | null
    /** Cidades do Bolsão da pessoa (opções do filtro de cidade), em ordem alfabética. */
    cidades: string[]
}

/** Um cliente da Minha carteira (issue #49). */
export interface PortfolioItemDto {
    id: string
    razaoSocial: string
    nomeFantasia: string | null
    cidade: string
    uf: string
    filialNome: string | null
    /** Vendedor do cliente (só na visão "Da equipe"; na "Minha", é a própria pessoa). */
    vendedorId: string | null
    vendedorNome: string | null
    situacaoCompra: ClientPurchaseStatusDto
    ultimaCompraEm: string | null
    /** Importância do cliente e o faturamento de 12 meses (issue #87). */
    importancia: import("@/features/client-importance/types").ClientImportanceDto
    /** Lead em andamento do cliente no Funil ("Abrir lead" no lugar de "Criar lead"). */
    lead: { id: string; etapa: import("@/features/funnel/constants").LeadStage } | null
    /** Selo do Agente Classificador; `null` com ele desligado. */
    classificador?: import("@/features/classificador/types").ClientClassificadorBadgeDto | null
    /** Próximo compromisso e tarefas abertas (issue #89); `null` sem "Tarefas e Agenda". */
    proximoPasso: import("@/features/agenda/types").ClientNextStepDto | null
    /** "Provisório: {nome} até dd/mm" (cobertura temporária ativa do dono, issue #88). */
    cobertura?: import("@/features/portfolios/types").CoverageBadgeDto | null
    /** "Volta ao Bolsão em {n} dias" (dentro da janela de aviso, issue #88). */
    voltaAoBolsaoEm?: number | null
    /** "Sem venda: volta ao Bolsão em {n} dias" (Prazo para vender cliente do Bolsão, issue #245). */
    semVendaVoltaEm?: number | null
    /** Ciclo de visita (issue #51): "Visita vencida há {n} dias" / "Nunca visitado"; `null` com Visitas desligado. */
    visita?: import("@/features/visits/types").ClientVisitCycleDto | null
    /** Localização conhecida do cliente (raio do check-in no aparelho, sem internet). */
    localizacao?: { latitude: number; longitude: number } | null
}

export interface PortfolioResponse {
    items: PortfolioItemDto[]
    total: number
    /** Próxima página (`offset`); `null` no fim. */
    nextOffset: number | null
    /** Visão efetivamente aplicada. */
    visao: import("@/features/portfolio/constants").PortfolioView
    /** A pessoa não tem a carteira restrita: vê o filtro Carteira (Minha / Da equipe). */
    podeVerEquipe: boolean
    /** Alguma regra da situação de compra usa a faixa "Em risco"; sem nenhuma, a opção sai do filtro. */
    faixaEmRisco: boolean
    /** Devolução ao Bolsão ligada na empresa (mostra o filtro "Perto de voltar ao Bolsão"). */
    devolucaoAtiva?: boolean
    /** Visitas ligado na empresa (filtro "Visita vencida", selo do ciclo e Check-in; issue #51). */
    visitasAtivo?: boolean
    /** Clientes da visão (sem os filtros da tela) na janela de aviso da devolução. */
    pertoDoBolsao?: number
}
