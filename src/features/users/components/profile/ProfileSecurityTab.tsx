"use client"

import { InDevelopment } from "@/components/feedback/InDevelopment"

/**
 * "Meu perfil" › Segurança: senha e sessões da conta.
 *
 * A troca de senha ainda não existe (fora do escopo da entrada com Auth.js, ver `docs/todo-auth.md`).
 */
export function ProfileSecurityTab() {
    return <InDevelopment title="Senha e acesso" dependency="A troca de senha pelo próprio usuário ainda está em desenvolvimento." />
}
