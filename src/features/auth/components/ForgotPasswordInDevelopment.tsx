import Link from "next/link"
import { Construction } from "lucide-react"
import { AuthCard } from "./AuthCard"

/** `/forgot-password`: a recuperação de senha ainda não existe — só o aviso e o caminho de volta. */
export function ForgotPasswordInDevelopment() {
    return (
        <AuthCard testId="forgot-password">
            <div className="flex flex-col items-start gap-4">
                <span className="flex size-12 items-center justify-center rounded-xl bg-brand-subtlest text-brand">
                    <Construction className="size-6" aria-hidden />
                </span>
                <div className="space-y-2">
                    <h1 className="text-[2rem] font-bold leading-tight tracking-tight text-default">Esqueci minha senha</h1>
                    <p className="inline-flex rounded-full border border-default px-3 py-1 text-sm font-medium text-subtle">Em desenvolvimento</p>
                    <p className="text-body-large text-subtle">A recuperação de senha pela própria tela ainda não está disponível. Peça a um administrador para redefinir a sua senha.</p>
                </div>
                <Link href="/sign-in" className="text-sm font-medium text-brand hover:underline focus-visible:underline focus-visible:outline-none">
                    Voltar para a entrada
                </Link>
            </div>
        </AuthCard>
    )
}
