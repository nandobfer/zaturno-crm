import type { Metadata } from "next"
import { AuthLayout } from "@/features/auth/components/AuthLayout"
import { SignInPending } from "@/features/auth/components/SignInPending"

export const metadata: Metadata = {
    title: "Entrar",
    robots: { index: false, follow: false },
}

/** TODO(Auth.js): formulário de entrada do Auth.js; ver `docs/todo-auth.md`. */
export default function SignInPage() {
    return (
        <AuthLayout>
            <SignInPending />
        </AuthLayout>
    )
}
