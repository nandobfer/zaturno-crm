import type { ConnectorId, SourceFieldColumn } from "@/features/data-sources/constants"
import type { PanelSetting } from "@/features/data-sources/panels/config"
import type { PermissionKey } from "@/lib/permissions/catalog"
import type { CustomFieldDecimals, CustomFieldEntity, CustomFieldFiller, CustomFieldPresentation, CustomFieldType, CustomFieldUse } from "./constants"

/** Valor gravado de um campo: data em `yyyy-MM-dd`, moeda em reais, lista múltipla como lista de opções. */
export type CustomFieldValue = string | number | boolean | string[] | null

export type CustomFieldValues = Record<string, CustomFieldValue>

/** Definição de um campo personalizado da empresa. */
export interface CustomFieldDto {
    id: string
    entidade: CustomFieldEntity
    chave: string
    rotulo: string
    descricao: string
    tipo: CustomFieldType
    opcoes: string[]
    /** Só tipo `numero` (inteiro ou decimal); `null` nos demais tipos. */
    casasDecimais: CustomFieldDecimals | null
    preenchidoPor: CustomFieldFiller
    /** Coluna do conector da fonte dona ligada ao campo (só "fonte"); `null` = a fonte manda pela chave (API). */
    colunaFonte: string | null
    /** Permissão para ver o valor (`null` = quem vê o cliente). */
    permissao: PermissionKey | null
    apresentacao: CustomFieldPresentation
    obrigatorio: boolean
    /** Atributo do produto interno (ex.: custo): nunca vai ao Agente Vendedor. Sempre `false` no cliente. */
    interno: boolean
    grupo: string
    ordem: number
    usos: Record<CustomFieldUse, boolean>
    arquivado: boolean
}

/** Aba "Ficha do cliente": todos os campos (com os arquivados) e a fonte dona dos clientes. */
export interface CustomFieldSettingsDto {
    campos: CustomFieldDto[]
    /** Fonte dona dos clientes, as colunas e os painéis (ligados/ordem) que o conector oferece; sem fonte, todo campo é das pessoas. */
    fonteClientes: { nome: string; conector: ConnectorId; colunas: SourceFieldColumn[]; paineis: PanelSetting[] } | null
    /**
     * Integração com colunas que NÃO é a fonte dos clientes: desligada pela empresa (Integrações
     * da empresa) ou trocada por outra fonte (Fontes de dados). Os campos ligados a ela continuam ativos,
     * com o último valor sincronizado.
     */
    fontePausada: {
        nome: string
        conector: ConnectorId
        colunas: SourceFieldColumn[]
        motivo: PausedReason
    } | null
    limite: number
}

/** Por que a integração não alimenta os clientes: desligada pela empresa ou outra fonte dona. */
export type PausedReason = "desligada" | "outra_fonte"
