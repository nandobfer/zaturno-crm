import { Lozenge } from "@/components/zaturno/lozenge"

/** Conta criada por convite e ainda sem a senha definida pelo link (ZC-82), nas listas de usuários. */
export function AwaitingPasswordBadge({ className }: { className?: string }) {
    return (
        <Lozenge appearance="warning" className={className}>
            Aguardando definir senha
        </Lozenge>
    )
}
