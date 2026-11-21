import type { ReactNode } from "react"

/** Conteúdo da tela de entrada/cadastro: direto sobre o fundo escuro, como na referência (o logo fica no `AuthLayout`). */
export function AuthCard({ children, testId }: { children: ReactNode; testId?: string }) {
    return (
        <section data-testid={testId} className="w-full">
            {children}
        </section>
    )
}
