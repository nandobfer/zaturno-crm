"use client"

import { ErrorState } from "@/components/feedback/ErrorState"
import { AuthLayout } from "@/features/auth/components/AuthLayout"
import { AuthCard } from "@/features/auth/components/AuthCard"

/** Fronteira de erro da entrada e do cadastro: uma falha de renderização mostra "tentar novamente". */
export default function AuthError({ reset }: { error: Error; reset: () => void }) {
    return (
        <AuthLayout>
            <AuthCard>
                <ErrorState title="Não foi possível abrir a tela de entrada" description="Algo deu errado ao montar esta tela." onRetry={reset} />
            </AuthCard>
        </AuthLayout>
    )
}
