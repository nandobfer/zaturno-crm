import Link from "next/link"
import { UserX } from "lucide-react"
import { AuthCard } from "./AuthCard"

/** `/sign-up` sem perfil padrão válido: o cadastro está fechado. */
export function SignUpUnavailable() {
    return (
        <AuthCard testId="sign-up-unavailable">
            <div className="text-center">
                <UserX className="mx-auto size-icon-lg text-icon-subtle" aria-hidden />
                <p className="mt-3 text-heading-small text-default">Cadastro indisponível</p>
                <p className="mt-2 text-body text-subtle">
                    Novos cadastros estão fechados no momento. Peça acesso a um administrador.
                </p>
                <Link href="/sign-in" className="mt-4 inline-block text-sm font-medium text-brand hover:underline">
                    Voltar para a entrada
                </Link>
            </div>
        </AuthCard>
    )
}
