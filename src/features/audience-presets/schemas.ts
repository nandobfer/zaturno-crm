import { z } from "zod"
import { campaignProductsSchema, presetFiltersSchema, segmentSchema } from "@/features/campaigns/schemas"
import { hasActiveFilters } from "@/features/campaigns/utils/segment-filters"
import { AUDIENCE_PRESET_DESCRIPTION_MAX, AUDIENCE_PRESET_ICONS, AUDIENCE_PRESET_NAME_MAX } from "./constants"

/** Público pronto (Configurações › Públicos prontos, #197): mesmo schema no formulário e na API. */
export const audiencePresetInputSchema = z.object({
    nome: z.string().trim().min(3, "Informe ao menos 3 caracteres").max(AUDIENCE_PRESET_NAME_MAX, `Máximo de ${AUDIENCE_PRESET_NAME_MAX} caracteres`),
    descricao: z.string().trim().max(AUDIENCE_PRESET_DESCRIPTION_MAX, `Máximo de ${AUDIENCE_PRESET_DESCRIPTION_MAX} caracteres`).default(""),
    icone: z.enum(AUDIENCE_PRESET_ICONS, { message: "Escolha um ícone" }),
    filtros: presetFiltersSchema.refine((filtros) => hasActiveFilters(filtros as never), { message: "Preencha ao menos um filtro" }),
    ativo: z.boolean().default(true),
})
export type AudiencePresetInput = z.input<typeof audiencePresetInputSchema>
export type AudiencePresetData = z.output<typeof audiencePresetInputSchema>

/** Edição parcial. Sem `.default()`: um campo ausente não pode apagar a descrição nem reativar o público. */
export const audiencePresetUpdateSchema = audiencePresetInputSchema.extend({ descricao: audiencePresetInputSchema.shape.descricao.unwrap(), ativo: z.boolean() }).partial()

/** Nova ordem dos públicos prontos (todos os da empresa). */
export const audiencePresetReorderSchema = z.object({ ids: z.array(z.string().regex(/^[a-f0-9]{24}$/i, "Identificador inválido")).min(1).max(200) })

/** Públicos prontos da etapa Segmento: as contagens usam as filiais e a lista da campanha (o pronto não mexe nelas). */
export const readyAudiencesSchema = z.object({
    filiais: segmentSchema.shape.filiais,
    lista: segmentSchema.shape.lista,
    campanha: campaignProductsSchema.nullable().optional(),
})
export type ReadyAudiencesInput = z.infer<typeof readyAudiencesSchema>
