"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Plug, Plus, RefreshCw, Trash2 } from "lucide-react"
import { Button, IconButton } from "@/components/zaturno/button"
import { Card } from "@/components/zaturno/card"
import { Skeleton } from "@/components/zaturno/skeleton"
import { Switch } from "@/components/zaturno/switch"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import { mcpToolRisk, type AssistantMcpServerDto, type AssistantMcpServerInput } from "../../mcp"
import { useAssistantMcpServers, useDeleteAssistantMcpServer, useRefreshAssistantMcpServer, useSaveAssistantMcpServer } from "../../hooks/useAssistantSettings"
import { AssistantMcpServerForm } from "./AssistantMcpServerForm"

export const toMcpInput = (server: AssistantMcpServerDto): AssistantMcpServerInput => ({
    name: server.name,
    slug: server.slug,
    description: server.description,
    enabled: server.enabled,
    transport: server.transport,
    url: server.url,
    headers: server.headers.map((header) => ({ key: header.key, value: null })),
    confirmations: server.confirmations,
    roleIds: server.roleIds,
})

/**
 * MCPs externos (cópia da seção MCPs do Agente Opex, só HTTP/SSE): cadastrar, testar e ver as ferramentas, ligar e
 * escolher os perfis que usam o servidor (padrão: nenhum — as ferramentas externas não seguem as permissões do CRM).
 */
export function AssistantMcpSection({ readOnly }: { readOnly: boolean }) {
    const servers = useAssistantMcpServers()
    const save = useSaveAssistantMcpServer()
    const remove = useDeleteAssistantMcpServer()
    const refresh = useRefreshAssistantMcpServer()
    const [editing, setEditing] = useState<AssistantMcpServerDto | "new" | null>(null)
    const [deleting, setDeleting] = useState<AssistantMcpServerDto | null>(null)

    if (servers.isLoading) return <Skeleton shape="rect" height="12rem" />
    if (servers.isError) return <ErrorState title="Não foi possível carregar os servidores MCP" onRetry={() => void servers.refetch()} />
    const list = servers.data ?? []

    return (
        <Card
            title="Servidores MCP externos"
            description="Serviços conectados por MCP (HTTP). Só as pessoas dos perfis escolhidos usam cada servidor; ações que alteram dados pedem confirmação no chat."
            actions={!readOnly && editing === null ? <Button appearance="default" onClick={() => setEditing("new")} iconBefore={Plus}>Adicionar servidor</Button> : undefined}
        >
            <AnimatePresence mode="wait" initial={false}>
                {editing !== null ? (
                    <motion.div key="form" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.18 }}>
                        <AssistantMcpServerForm
                            initial={editing === "new" ? null : toMcpInput(editing)}
                            pending={save.isPending}
                            onCancel={() => setEditing(null)}
                            onSubmit={(input) => save.mutate({ id: editing === "new" ? null : editing.id, input }, { onSuccess: () => setEditing(null) })}
                        />
                    </motion.div>
                ) : list.length === 0 ? (
                    <motion.div key="empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                        <EmptyState icon={Plug} title="Nenhum servidor MCP" description="Conecte serviços externos que o assistente pode usar." actionLabel={readOnly ? undefined : "Adicionar servidor"} onAction={readOnly ? undefined : () => setEditing("new")} />
                    </motion.div>
                ) : (
                    <motion.ul key="list" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="space-y-2">
                        {list.map((server) => (
                            <li key={server.id} className="rounded-md border px-3 py-2">
                                <div className="flex flex-wrap items-center gap-2">
                                    <button type="button" className="min-w-0 flex-1 text-left" onClick={() => !readOnly && setEditing(server)} disabled={readOnly}>
                                        <p className="truncate text-sm font-medium">{server.name}</p>
                                        <p className="truncate text-xs text-muted-foreground">
                                            {server.url} · {server.tools.length} ferramentas · {server.roleIds.length ? `${server.roleIds.length} perfis` : "Nenhum perfil"}
                                        </p>
                                        {server.lastError && <p className="truncate text-xs text-destructive">Última conexão falhou: {server.lastError}</p>}
                                    </button>
                                    <Button appearance="subtle" onClick={() => refresh.mutate(server.id)} disabled={readOnly} isLoading={refresh.isPending && refresh.variables === server.id} iconBefore={RefreshCw}>
                                        Testar
                                    </Button>
                                    <Switch label={`Ligar ${server.name}`} isLabelHidden checked={server.enabled} disabled={readOnly || save.isPending} onCheckedChange={(enabled) => save.mutate({ id: server.id, input: { ...toMcpInput(server), enabled } })} />
                                    <IconButton appearance="subtle" onClick={() => setDeleting(server)} disabled={readOnly} label={`Excluir ${server.name}`} icon={Trash2} />
                                </div>
                                {server.tools.length > 0 && (
                                    <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                                        {server.tools.map((tool) => `${tool.title}${mcpToolRisk(tool.annotations) === "read" ? "" : " (pede confirmação)"}`).join(" · ")}
                                    </p>
                                )}
                            </li>
                        ))}
                    </motion.ul>
                )}
            </AnimatePresence>
            <ConfirmDialog
                open={deleting !== null}
                onOpenChange={(open) => !open && setDeleting(null)}
                title="Excluir o servidor MCP?"
                description={`O assistente deixa de usar as ferramentas de ${deleting?.name ?? ""}.`}
                confirmLabel="Excluir"
                variant="destructive"
                onConfirm={() => {
                    if (deleting) remove.mutate(deleting.id)
                    setDeleting(null)
                }}
            />
        </Card>
    )
}
