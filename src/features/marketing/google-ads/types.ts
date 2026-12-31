import type { ConversionAttemptDto, ConversionEventDto } from "../conversions/types"
import type { DeliveryStatus, ConversionFact, Impediment } from "../conversions/constants"
import type { DeliveryMode } from "../conversions/destination-contract"
import type { ConnectionStatus, MappingMode, MappingStatus, OriginKind } from "./constants"

/** Contas e ações são citadas pelo id interno; nenhum identificador do Google sai do servidor. */
export interface GoogleAccountDto {
    id: string
    nome: string
    gerenciadora: boolean
    teste: boolean
    selecionada: boolean
    /** As ações desta conta são administradas por outra (gerenciadora). */
    conversoesEmOutraConta: boolean
    acompanhamentoAtivo: boolean
    autoTagging: boolean
    termosAceitos: boolean
    eclAtivo: boolean
}

export interface GoogleActionDto {
    id: string
    nome: string
    contaNome: string
    janelaDias: number
    umaPorClique: boolean
    primaria: boolean
    /** A conta dona aceita dados protegidos do contato. */
    aceitaContato: boolean
}

export interface GoogleConnectionDto {
    id: string
    rotulo: string
    situacao: ConnectionStatus
    contas: GoogleAccountDto[]
    acoes: GoogleActionDto[]
    atualizadaEm: string | null
    versao: number
}

export interface GoogleMappingDto {
    id: string
    evento: { id: string; nome: string; ativo: boolean }
    origem: { tipo: OriginKind; siteId: string | null; formId: string | null; nome: string }
    conexaoId: string
    /** `null` = a ação não está mais disponível na conexão. */
    acaoId: string | null
    contaNome: string
    acaoNome: string
    primaria: boolean
    ecl: boolean
    modo: MappingMode
    situacao: MappingStatus
    problema: string | null
    validadaEm: string | null
    podeAtivar: boolean
    configuracao: number
    desde: string
    ativadoEm: string | null
    ativadoPorNome: string | null
    versao: number
}

export interface GoogleAdsDto {
    /** A administração já cadastrou o aplicativo do Google. */
    configurado: boolean
    /** Motivo de nada ser enviado agora (plano ou Marketing desligado). */
    indisponivel: string | null
    conexoes: GoogleConnectionDto[]
    vinculos: GoogleMappingDto[]
    eventos: Array<Pick<ConversionEventDto, "id" | "nome" | "ativo">>
    sites: Array<{ id: string; nome: string; formularios: Array<{ id: string; nome: string }> }>
    /** A pessoa alcança todas as filiais e carteiras. */
    podeAtivar: boolean
}

/** Ação localizada pelo ID do Google, já na lista da conexão. */
export interface GoogleActionLocatedDto {
    acaoId: string
    situacao: GoogleAdsDto
}

export interface GoogleDeliveryDto {
    id: string
    modo: DeliveryMode
    revisao: number
    contaNome: string
    acaoNome: string
    situacao: DeliveryStatus
    impedimentos: Array<{ codigo: Impediment; texto: string }>
    motivo: string | null
    avisos: string[]
    ultimaEm: string | null
    proximaEm: string | null
    /** O marco foi desfeito ou unificado depois do envio: a correção é feita no Google Ads. */
    correcaoExterna: boolean
    tentativa?: string
    podeRepetir: boolean
    /** Destino que a validação usaria agora; `null` = não pode validar. */
    validacao: { vinculoId: string; configuracao: number; contaNome: string; acaoNome: string } | null
    tentativas: ConversionAttemptDto[]
}

export interface GoogleDeliveryListItemDto extends Omit<GoogleDeliveryDto, "tentativas"> {
    leadId: string
    leadCodigo: string
    acontecimento: ConversionFact
    eventos: string[]
    ocorridaEm: string
}
