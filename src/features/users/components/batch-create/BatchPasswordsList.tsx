"use client"

import { Copy, KeyRound } from "lucide-react"
import { toast } from "sonner"
import { Alert } from "@/components/zaturno/alert"
import { Button } from "@/components/zaturno/button"
import type { BatchCreatedDto } from "../../services/batch-create-service"

async function copy(text: string, success: string) {
    try {
        await navigator.clipboard.writeText(text)
        toast.success(success)
    } catch {
        toast.error("Não foi possível copiar. Selecione e copie manualmente.")
    }
}

/**
 * Senhas temporárias dos usuários criados no lote. Elas só existem nesta resposta: ao sair da tela não
 * há como vê-las de novo (a redefinição de senha pelo administrador ainda não existe).
 */
export function BatchPasswordsList({ criados: todos }: { criados: readonly BatchCreatedDto[] }) {
    // ZC-82: quem recebeu convite por e-mail não tem senha temporária.
    const criados = todos.filter((item): item is BatchCreatedDto & { senhaTemporaria: string } => item.senhaTemporaria !== null)
    if (criados.length === 0) return null
    const all = criados.map((item) => `${item.email}\t${item.senhaTemporaria}`).join("\n")
    return (
        <Alert
            appearance="warning"
            title="Senhas temporárias — exibidas uma única vez"
            actions={
                <Button iconBefore={Copy} onClick={() => void copy(all, "Senhas copiadas")}>
                    Copiar todas
                </Button>
            }
        >
            <p>Copie e entregue a cada pessoa agora: estas senhas não aparecem de novo e não são enviadas por e-mail.</p>
            <ul className="mt-2 max-h-64 space-y-1 overflow-auto" data-testid="lote-senhas">
                {criados.map((item) => (
                    <li key={item.email} className="flex items-center gap-2 text-xs">
                        <KeyRound className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span className="min-w-0 flex-1 truncate font-mono">{item.email}</span>
                        <code className="rounded bg-muted px-1.5 py-0.5 font-mono" data-testid="lote-senha">
                            {item.senhaTemporaria}
                        </code>
                        <button
                            type="button"
                            className="rounded p-1 hover:bg-muted"
                            aria-label={`Copiar a senha de ${item.email}`}
                            onClick={() => void copy(item.senhaTemporaria, "Senha copiada")}
                        >
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                    </li>
                ))}
            </ul>
        </Alert>
    )
}
