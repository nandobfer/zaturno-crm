import { CHANNEL } from "../destinations/meta-conversion-leads/constants"
import { META_WEB_CHANNEL } from "../destinations/meta-web/constants"
import { META_WHATSAPP_CHANNEL } from "../destinations/meta-whatsapp/constants"

// Antes de `canal`, só as entregas de formulários tinham o subdocumento próprio.
const linked = { conexaoId: { $type: "objectId" } }
export const metaQueues = {
    whatsapp: { ...linked, canal: { $in: [META_WHATSAPP_CHANNEL, null] }, formularioMeta: null },
    web: { ...linked, canal: META_WEB_CHANNEL },
    forms: { ...linked, canal: { $in: [CHANNEL, null] }, "formularioMeta.ordem": { $type: "number" } },
}
