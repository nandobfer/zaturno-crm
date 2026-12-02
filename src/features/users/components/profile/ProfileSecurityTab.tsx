"use client"

import { InDevelopment } from "@/components/feedback/InDevelopment"
import { DeleteAccountSection } from "./DeleteAccountSection"

/**
 * "Meu perfil" › Segurança: senha e sessões da conta e, abaixo, "Excluir conta" (ZC-80: instruções e pedido por e-mail).
 *
 * A troca de senha ainda não existe (fora do escopo da entrada com Auth.js, ver `docs/todo-auth.md`).
 */
export function ProfileSecurityTab({ me }: { me: { email: string } }) {
    return (
        <div className="flex flex-col gap-400">
            <InDevelopment title="Senha e acesso" dependency="A troca de senha pelo próprio usuário ainda está em desenvolvimento." />
            <DeleteAccountSection variant="perfil" email={me.email} />
        </div>
    )
}
