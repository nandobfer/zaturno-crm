"use client"

import { useMemo, useState } from "react"
import { toast } from "sonner"
import { IconButton } from "@/components/zaturno/button"
import { MCP_ENDPOINT_PATH } from "@/features/mcp/constants"

/** Como conectar um cliente MCP: o endereço e um exemplo de configuração (OpenCode e Claude), para copiar. */
export function McpConnectCard() {
    const [copied, setCopied] = useState<string | null>(null)
    const url = useMemo(() => (typeof window === "undefined" ? MCP_ENDPOINT_PATH : `${window.location.origin}${MCP_ENDPOINT_PATH}`), [])
    const config = JSON.stringify({ mcp: { zaturno: { type: "remote", url, headers: { Authorization: "Bearer ztn_…" } } } }, null, 2)

    const copy = async (value: string, what: string) => {
        await navigator.clipboard.writeText(value)
        setCopied(what)
        toast.success("Copiado.")
    }

    return (
        <section className="space-y-3 rounded-md border bg-card p-4" aria-labelledby="mcp-connect-title">
            <div>
                <h2 id="mcp-connect-title" className="text-sm font-semibold">
                    Como conectar
                </h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                    Servidor MCP (Streamable HTTP). Envie o token no cabeçalho <code className="font-mono">Authorization: Bearer …</code>.
                </p>
            </div>
            <div className="flex items-center gap-2 rounded-md border border-default bg-neutral p-2">
                <code className="min-w-0 flex-1 break-all font-mono text-xs">{url}</code>
                <IconButton icon={copied === "url" ? "check" : "copy"} label="Copiar endereço" appearance="default" size="sm" onClick={() => void copy(url, "url")} />
            </div>
            <div className="flex items-start gap-2 rounded-md border border-default bg-neutral p-2">
                <pre className="min-w-0 flex-1 overflow-x-auto font-mono text-xs">{config}</pre>
                <IconButton icon={copied === "config" ? "check" : "copy"} label="Copiar configuração" appearance="default" size="sm" onClick={() => void copy(config, "config")} />
            </div>
            <p className="text-xs text-muted-foreground">
                No OpenCode, a configuração acima vai em <code className="font-mono">opencode.json</code>. No Claude, adicione um conector personalizado com o mesmo endereço e o cabeçalho de autorização.
            </p>
        </section>
    )
}
