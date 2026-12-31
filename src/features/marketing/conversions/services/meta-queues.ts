import { CHANNEL } from "../destinations/meta-conversion-leads/constants"
import { META_WEB_CHANNEL } from "../destinations/meta-web/constants"
import { META_WHATSAPP_CHANNEL } from "../destinations/meta-whatsapp/constants"

// Antes de `canal`, só as entregas de formulários tinham o subdocumento próprio.
const linked = { conexaoId: { $type: "objectId" } }
// O alias de consulta "number" inclui todos os tipos numéricos, mas não é um tipo BSON individual.
export const hasFormStage: Record<string, { $type: "number" }> = { "formularioMeta.ordem": { $type: "number" } }
export const metaQueues = {
    whatsapp: { ...linked, canal: { $in: [META_WHATSAPP_CHANNEL, null] }, formularioMeta: null },
    web: { ...linked, canal: META_WEB_CHANNEL },
    forms: { ...linked, canal: { $in: [CHANNEL, null] }, ...hasFormStage },
}
