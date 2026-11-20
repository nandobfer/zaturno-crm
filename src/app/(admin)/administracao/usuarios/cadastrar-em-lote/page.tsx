import type { Metadata } from "next"
import { BatchCreateView } from "@/features/users/components/batch-create/BatchCreateView"

export const metadata: Metadata = { title: "Cadastrar várias pessoas" }

/**
 * Cadastro em lote (#246) — página, e não diálogo: um Esc ou clique fora apagaria a lista colada.
 * A guarda da rota exige `users.invite_batch` (`route-permissions.ts`); as APIs revalidam.
 */
export default function CadastrarEmLotePage() {
    return <BatchCreateView />
}
