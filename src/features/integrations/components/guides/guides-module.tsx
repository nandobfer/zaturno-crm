"use client"

import type { GuiasClientOptions } from "@nandobfer/integracoes/guias/react"
import { UnsavedChangesDialog } from "@/components/feedback/UnsavedChangesDialog"
import { useUnsavedChangesGuard } from "@/features/layout/hooks/useUnsavedChangesGuard"
import { GUIDE_PREVIEW_PARAM } from "@/features/guides/constants"
import { GUIDE_SCHEMAS } from "@/features/guides/schemas"
import { newNonce, storePreview } from "@/features/guides/utils/selection-bridge"
import { GuideContentPreview } from "./GuideContentPreview"
import { GuideStepFields } from "./GuideStepFields"
import { canOpenOnScreen, OpenOnScreenDialog, screenUrl } from "./OpenOnScreenDialog"

/**
 * Peças do Zaturno no card do módulo `/guias` da biblioteca (ZC-76): os campos de cada passo (elementos do catálogo,
 * modo de seleção na tela real e botões), a prévia do conteúdo com "Ver na tela", a prévia do rascunho numa aba nova
 * (na empresa escolhida) e os textos que citam o agente assistente.
 */

function GuidesUnsavedGuard({ dirty, onDiscard }: { dirty: boolean; onDiscard: () => void }) {
    const leave = useUnsavedChangesGuard({ dirty, onDiscard })
    return <UnsavedChangesDialog {...leave.dialog} />
}

export const GUIAS_CLIENT_OPTIONS: GuiasClientOptions = {
    schemas: GUIDE_SCHEMAS,
    StepFields: GuideStepFields,
    ContentPreview: GuideContentPreview,
    preview: {
        canOpen: canOpenOnScreen,
        Dialog: OpenOnScreenDialog,
        open: (rota, slug, content) => {
            const nonce = newNonce()
            storePreview(nonce, rota, content)
            const url = screenUrl(rota, slug, GUIDE_PREVIEW_PARAM, nonce)
            if (url) window.open(url, "_blank", "noopener")
        },
    },
    UnsavedGuard: GuidesUnsavedGuard,
    newStepId: newNonce,
    texts: {
        title: "Guias de primeiros passos",
        description: "Cada tela pode ter um guia, falado pelo agente assistente na primeira visita de cada pessoa, com os elementos realçados.",
        archiveDescription: "O guia some para todos e da lista de conversas do assistente, e a tela fica livre para outro guia. As versões continuam no histórico.",
        titleHelper: "Aparece no painel do guia e na lista de conversas do assistente.",
        conflictDescription: "Outra pessoa, o assistente ou o MCP alterou o rascunho ou publicou. Suas alterações continuam aqui; salvar ou publicar agora substitui a mudança feita.",
    },
}
