import { z } from "zod"
import { guideSchemasFor } from "@nandobfer/integracoes/guias"
import { DYNAMIC_SEGMENT, isGuideRoutePattern } from "./catalog/routes"
import { guideTargetById } from "./catalog/targets"

/**
 * Schemas dos guias (ZC-24): os MESMOS na API, no formulário do editor e nas ferramentas do MCP e do assistente.
 * Montados pelo módulo `/guias` da biblioteca (ZC-76) a partir do catálogo de telas e elementos do Zaturno.
 */

const objectId = z.string().regex(/^[a-f0-9]{24}$/i, "Id inválido")

export const GUIDE_SCHEMAS = guideSchemasFor({
    isRoutePattern: isGuideRoutePattern,
    isDestination: (value) => isGuideRoutePattern(value) && !value.includes(DYNAMIC_SEGMENT),
    targetExists: (id) => Boolean(guideTargetById(id)),
})

export const { guideRouteField, guideActionSchema, guideStepSchema, guideContentSchema, guideCreateSchema, guideDraftSchema, guidePublishSchema } = GUIDE_SCHEMAS

export { guideActivateVersionSchema, guideCurrentQuerySchema, guideListQuerySchema, guideMissingTargetsSchema, guideOpenedSchema, guideStatusSchema } from "@nandobfer/integracoes/guias"

export { objectId as guideObjectId }

export type { GuideAction, GuideContent, GuideContentInput, GuideStep } from "@nandobfer/integracoes/guias"
