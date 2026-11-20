import { Construction } from "lucide-react"

/**
 * Painel da tela de entrada enquanto a autenticação não existe.
 *
 * TODO(Auth.js): substituir pelo formulário de entrada do Auth.js; ver `docs/todo-auth.md`.
 */
export function SignInPending() {
    return (
        <section aria-labelledby="sign-in-pending-title" data-testid="sign-in-pending" className="w-full max-w-[24rem] rounded-lg border border-border bg-card p-6 text-center shadow-sm">
            <Construction className="mx-auto size-icon-lg text-icon-subtle" aria-hidden />
            <p id="sign-in-pending-title" className="mt-3 text-heading-small text-default">
                Entrar no Zaturno
            </p>
            <span className="mt-2 inline-block rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">Em desenvolvimento</span>
            <p className="mt-3 text-body text-subtle">A nova autenticação do CRM está em desenvolvimento. Em breve você poderá entrar por aqui.</p>
        </section>
    )
}
