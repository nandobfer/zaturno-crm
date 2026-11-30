"use client"

import type { LandingClientOptions } from "@nandobfer/integracoes/landing/react"
import { UnsavedChangesDialog } from "@/components/feedback/UnsavedChangesDialog"
import { useUnsavedChangesGuard } from "@/features/layout/hooks/useUnsavedChangesGuard"
import { DEFAULT_LANDING_CONTENT } from "@/features/landing/content"
import { landingContentSchema, landingPublishSchema, type LandingContent } from "@/features/landing/schemas"
import { LandingDraftFields } from "./LandingDraftFields"
import { LandingVersionPreview } from "./LandingVersionPreview"
import type { LandingForm } from "./landing-form"

/**
 * Peças do Zaturno no card do módulo `/landing` da biblioteca (ZC-76): os campos do conteúdo (abas no caminho, páginas
 * dos agentes, destaque do botão Agentes, partículas), a prévia, o schema e o conteúdo de fábrica.
 */

function LandingUnsavedGuard({ dirty, onDiscard }: { dirty: boolean; onDiscard: () => void }) {
    const leave = useUnsavedChangesGuard({ dirty, onDiscard })
    return <UnsavedChangesDialog {...leave.dialog} />
}

export const LANDING_CLIENT_OPTIONS: LandingClientOptions<LandingForm> = {
    publishSchema: landingPublishSchema,
    contentSchema: landingContentSchema,
    defaultContent: DEFAULT_LANDING_CONTENT,
    Fields: LandingDraftFields,
    Preview: ({ content }) => <LandingVersionPreview content={content as LandingContent} />,
    UnsavedGuard: LandingUnsavedGuard,
}
