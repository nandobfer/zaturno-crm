"use client"

import { ErrorState } from "@/components/feedback/ErrorState"

/** Fronteira de erro do formulário de template: uma falha de renderização não derruba o app. */
export default function WhatsAppTemplateError({ reset }: { error: Error; reset: () => void }) {
    return <ErrorState title="Não foi possível abrir o template" description="Algo deu errado ao montar esta tela." onRetry={reset} />
}
