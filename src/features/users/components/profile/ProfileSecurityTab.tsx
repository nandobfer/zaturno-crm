"use client"

import { InDevelopment } from "@/components/feedback/InDevelopment"

/**
 * "Meu perfil" › Segurança: senha e sessões da conta.
 *
 * TODO(Auth.js): a troca de senha volta com a autenticação (Auth.js); ver `docs/todo-auth.md`.
 */
export function ProfileSecurityTab() {
    return <InDevelopment title="Senha e acesso" dependency="A troca de senha chega junto com a nova autenticação do CRM." />
}
