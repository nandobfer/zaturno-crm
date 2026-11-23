/** Guias de primeiros passos (ZC-24): limites, mensagens e eventos. */

export const GUIDE_INTEGRATION_ID = "guides"

export const GUIDE_LIMITS = {
    tituloGuia: 80,
    passos: 15,
    tituloPasso: 60,
    textoPasso: 280,
    alvos: 5,
    acoes: 3,
    rotuloAcao: 40,
    complemento: 120,
    notas: 500,
    legenda: 140,
} as const

/** Variável do texto trocada pelo nome configurado do agente assistente. */
export const GUIDE_AGENT_VARIABLE = "{{agente}}"

export const GUIDE_AUDIT_ENTITY = "GuiaPrimeirosPassos"
export const HIGHLIGHT_AUDIT_ENTITY = "DestaqueTela"

/** Evento no canal da integração (`private-integration-guides`): `{ guideId }`. */
export const GUIDES_UPDATED_EVENT = "guides-updated"

export const GUIDE_MESSAGES = {
    unchanged: "O conteúdo é igual ao da versão vigente.",
    conflict: "Outra pessoa alterou este guia ao mesmo tempo. Recarregue e revise.",
    routeTaken: "Esta tela já tem um guia. Edite o guia existente.",
    notPublished: "Publique uma versão antes de ativar o guia.",
    notFound: "Guia não encontrado.",
    versionNotFound: "Versão não encontrada.",
    archived: "Este guia está arquivado. Desarquive para alterar.",
    invalidRoute: "Escolha uma tela da lista.",
} as const

/** Espera curta por elemento que aparece depois (lista virtualizada, render tardio). */
export const GUIDE_TARGET_WAIT_MS = 2500

/** Parâmetros de URL do modo de seleção e da prévia (a outra aba lê o nonce no `localStorage`). */
export const GUIDE_SELECTION_PARAM = "guia-selecao"
export const GUIDE_PREVIEW_PARAM = "guia-previa"
export const GUIDE_CHANNEL_NAME = "zaturno:guides"
export const GUIDE_PREVIEW_STORAGE_PREFIX = "zaturno:guide-preview:"
export const GUIDE_SELECTION_STORAGE_PREFIX = "zaturno:guide-selection:"
