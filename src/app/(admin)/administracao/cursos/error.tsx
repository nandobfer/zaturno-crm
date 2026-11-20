"use client"

import { ErrorState } from "@/components/feedback/ErrorState"

/** Fronteira de erro do painel de cursos: uma falha de renderização não derruba a Administração. */
export default function CursosError({ reset }: { error: Error; reset: () => void }) {
    return <ErrorState title="Não foi possível abrir os cursos" description="Algo deu errado ao montar esta tela." onRetry={reset} />
}
