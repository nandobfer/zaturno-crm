import type { ConversionFact } from "../../constants"
import type { ConnectionMode } from "../meta-whatsapp/constants"
export interface Configuration {
    nome: string
    datasetId: string
    formularios: string[]
    etapas: Array<{ eventoId: string; nome: string }>
}
export interface Stage {
    eventoId: string
    nome: string
    acontecimento: Exclude<ConversionFact, "submissao_site">
    referencia: string | null
}
export interface Options {
    formularios: Array<{ id: string; nome: string }>
    eventos: Array<{ id: string; nome: string; acontecimento: Exclude<ConversionFact, "submissao_site">; referencia: string | null }>
}
export interface ConnectionDto extends Configuration {
    id: string
    requerAtencao: boolean
    revisao: number
    modo: ConnectionMode
    pendencias: string[]
    verificada: boolean
    testada: boolean
    ultimaVerificacao: string | null
    ultimoTeste: string | null
    resultado: string | null
    historico: Array<{ em: string; acao: string; revisao: number }>
}
export interface Overview {
    conexoes: ConnectionDto[]
    podeConfigurar: boolean
    podeGerir: boolean
}
