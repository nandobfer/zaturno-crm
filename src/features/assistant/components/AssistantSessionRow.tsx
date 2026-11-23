"use client"

import { useState } from "react"
import { formatDistanceToNow } from "date-fns"
import { ptBR } from "date-fns/locale"
import { AnimatePresence, motion } from "framer-motion"
import { Archive, ArchiveRestore, Check, Compass, Pencil, Trash2, type LucideIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import { ASSISTANT_TITLE_MAX } from "../constants"
import { useUpdateAssistantSession } from "../hooks/useAssistantSessions"
import type { AssistantSessionDto } from "../types"
import { ASSISTANT_STATUS_LABELS, AssistantStatusDot } from "./AssistantStatusDot"

/** Linha de uma conversa na lista: abrir, renomear (Esc cancela), arquivar e excluir. */
export function AssistantSessionRow({ session, active, onOpen, onDelete }: { session: AssistantSessionDto; active: boolean; onOpen: (id: string) => void; onDelete: (session: AssistantSessionDto) => void }) {
    const update = useUpdateAssistantSession()
    const [editing, setEditing] = useState(false)
    const [title, setTitle] = useState(session.title)
    // Sessão de guia (ZC-24): o título é o do guia; abrir reabre o guia na tela.
    const isGuide = session.tipo === "guia"

    const saveTitle = () => {
        const next = title.trim()
        setEditing(false)
        if (next && next !== session.title) update.mutate({ id: session.id, title: next.slice(0, ASSISTANT_TITLE_MAX) })
        else setTitle(session.title)
    }

    return (
        <div className="pb-1.5">
            <div className={cn("group relative rounded-md border px-3 py-2 transition-colors", active ? "border-primary/50 bg-primary/10" : "border-transparent hover:border-border hover:bg-muted/40")}>
                <AnimatePresence mode="wait" initial={false}>
                    {editing ? (
                        <motion.form
                            key="edit"
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: 0.12 }}
                            className="flex items-center gap-1.5"
                            onSubmit={(event) => {
                                event.preventDefault()
                                saveTitle()
                            }}
                        >
                            <Input
                                autoFocus
                                value={title}
                                maxLength={ASSISTANT_TITLE_MAX}
                                onChange={(event) => setTitle(event.target.value)}
                                onKeyDown={(event) => {
                                    if (event.key !== "Escape") return
                                    setEditing(false)
                                    setTitle(session.title)
                                }}
                                aria-label="Título da conversa"
                                className="h-7 text-xs"
                            />
                            <Button type="submit" size="icon" variant="ghost" className="h-7 w-7" aria-label="Salvar título">
                                <Check className="h-3.5 w-3.5" aria-hidden />
                            </Button>
                        </motion.form>
                    ) : (
                        <motion.button key="view" type="button" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.12 }} onClick={() => onOpen(session.id)} className="block w-full text-left outline-none focus-visible:ring-2 focus-visible:ring-primary/70">
                            <span className="flex items-center gap-2 pr-20">
                                <AssistantStatusDot status={session.status} />
                                <span className="truncate text-sm font-medium">{session.title || "Nova conversa"}</span>
                                {isGuide && (
                                    <span data-testid="assistant-session-guide-badge" className="inline-flex shrink-0 items-center gap-1 rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                                        <Compass className="h-3 w-3" aria-hidden />
                                        Guia
                                    </span>
                                )}
                            </span>
                            {session.summary && <span className="mt-0.5 line-clamp-2 block text-xs text-muted-foreground">{session.summary}</span>}
                            <span className="mt-1 block text-[10px] text-muted-foreground/80">
                                {formatDistanceToNow(new Date(session.lastMessageAt), { addSuffix: true, locale: ptBR })}
                                {session.status !== "idle" ? ` · ${ASSISTANT_STATUS_LABELS[session.status]}` : ""}
                            </span>
                        </motion.button>
                    )}
                </AnimatePresence>
                {!editing && (
                    <div className="absolute right-2 top-2 flex gap-0.5 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
                        {!isGuide && <RowAction label="Renomear" onClick={() => setEditing(true)} icon={Pencil} />}
                        <RowAction label={session.archived ? "Desarquivar" : "Arquivar"} onClick={() => update.mutate({ id: session.id, archived: !session.archived })} icon={session.archived ? ArchiveRestore : Archive} />
                        <RowAction label="Excluir" onClick={() => onDelete(session)} icon={Trash2} destructive />
                    </div>
                )}
            </div>
        </div>
    )
}

function RowAction({ label, onClick, icon: Icon, destructive }: { label: string; onClick: () => void; icon: LucideIcon; destructive?: boolean }) {
    return (
        <button type="button" onClick={onClick} aria-label={label} title={label} className={cn("rounded p-1 text-muted-foreground transition-colors hover:bg-muted", destructive ? "hover:text-destructive" : "hover:text-foreground")}>
            <Icon className="h-3.5 w-3.5" aria-hidden />
        </button>
    )
}
