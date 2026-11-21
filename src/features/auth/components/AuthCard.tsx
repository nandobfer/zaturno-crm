import type { ReactNode } from "react"

/** Painel branco da tela de entrada/cadastro (sem título próprio: a marca fica no `AuthLayout`). */
export function AuthCard({ children, testId }: { children: ReactNode; testId?: string }) {
    return (
        <section data-testid={testId} className="w-full max-w-[24rem] rounded-lg border border-border bg-card p-6 shadow-sm">
            {children}
        </section>
    )
}
