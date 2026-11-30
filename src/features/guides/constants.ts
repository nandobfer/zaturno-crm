/** Guias de primeiros passos (ZC-24): limites, mensagens e eventos. */

/** Id, limites, entidade da auditoria, evento (`private-integration-guides`, `{ guideId }`) e mensagens: módulo `/guias` (ZC-76). */
export { GUIAS_INTEGRATION_ID as GUIDE_INTEGRATION_ID, GUIDE_AUDIT_ENTITY, GUIDE_LIMITS, GUIDE_MESSAGES, GUIDES_UPDATED_EVENT } from "@nandobfer/integracoes/guias"

/** Variável do texto trocada pelo nome configurado do agente assistente. */
export const GUIDE_AGENT_VARIABLE = "{{agente}}"

export const HIGHLIGHT_AUDIT_ENTITY = "DestaqueTela"

/** Espera curta por elemento que aparece depois (lista virtualizada, render tardio). */
export const GUIDE_TARGET_WAIT_MS = 2500

/** Parâmetros de URL do modo de seleção e da prévia (a outra aba lê o nonce no `localStorage`). */
export const GUIDE_SELECTION_PARAM = "guia-selecao"
export const GUIDE_PREVIEW_PARAM = "guia-previa"
export const GUIDE_CHANNEL_NAME = "zaturno:guides"
export const GUIDE_PREVIEW_STORAGE_PREFIX = "zaturno:guide-preview:"
export const GUIDE_SELECTION_STORAGE_PREFIX = "zaturno:guide-selection:"
