"use client"

import { ErrorState } from "@/components/feedback/ErrorState"

/** Fronteira de erro do Aprender: uma falha de renderização não derruba o app inteiro; o menu continua na tela. */
export default function AprenderError({ reset }: { error: Error; reset: () => void }) {
    return <ErrorState title="Não foi possível abrir o Aprender" description="Algo deu errado ao montar esta tela." onRetry={reset} />
}
