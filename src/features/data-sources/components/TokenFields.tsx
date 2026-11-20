"use client"

import { useState } from "react"
import { ShieldAlert } from "lucide-react"
import { toast } from "sonner"
import { IconButton } from "@/components/zaturno/button"
import { Checkbox, CheckboxGroup } from "@/components/zaturno/checkbox"
import { INBOUND_ENTITIES, type InboundEntity } from "../schemas"

export const TOKEN_ENTITY_LABELS: Record<InboundEntity, string> = { clientes: "Clientes", produtos: "Produtos", ofertas: "Ofertas", estoque: "Estoque", historicoCompras: "Histórico de compras" }

/** "Pode enviar": as entidades da API de entrada que o token libera. */
export function TokenEntitiesField({ value, onChange, error }: { value: InboundEntity[]; onChange: (value: InboundEntity[]) => void; error?: string }) {
    return (
        <CheckboxGroup label="Pode enviar" error={error}>
            <div className="flex flex-wrap gap-x-4 gap-y-2">
                {INBOUND_ENTITIES.map((entidade) => (
                    <Checkbox
                        key={entidade}
                        label={TOKEN_ENTITY_LABELS[entidade]}
                        checked={value.includes(entidade)}
                        onCheckedChange={(checked) => onChange(checked === true ? [...value, entidade] : value.filter((item) => item !== entidade))}
                    />
                ))}
            </div>
        </CheckboxGroup>
    )
}

/** O valor do token, que aparece UMA vez: copiar e o aviso de uso. */
export function TokenReveal({ token, scope }: { token: string; scope: string }) {
    const [copied, setCopied] = useState(false)
    const copy = async () => {
        await navigator.clipboard.writeText(token)
        setCopied(true)
        toast.success("Token copiado.")
    }
    return (
        <>
            <div className="flex items-center gap-2 rounded-md border border-default bg-neutral p-2">
                <code className="min-w-0 flex-1 break-all font-mono text-xs">{token}</code>
                <IconButton icon={copied ? "check" : "copy"} label="Copiar token" appearance="default" size="sm" onClick={() => void copy()} />
            </div>
            <p className="flex items-start gap-2 text-xs text-subtle">
                <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-icon-warning" aria-hidden />
                <span>
                    Use no cabeçalho <code className="font-mono">Authorization: Bearer …</code>. O token envia dados {scope}: entregue só ao sistema que vai usá-lo.
                </span>
            </p>
        </>
    )
}
