"use client"

import type { ReactNode } from "react"
import { useRouter } from "next/navigation"
import { History, Maximize2, MessageSquarePlus, Minimize2, Settings, X } from "lucide-react"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"
import { ASSISTANT_SETTINGS_HREF } from "../constants"
import { AssistantMark } from "./AssistantMark"

interface AssistantHeaderProps {
    displayName: string
    canConfigure: boolean
    listOpen: boolean
    onToggleList: () => void
    onNew: () => void
    maximized: boolean
    onToggleMaximize?: () => void
    onClose: () => void
}

/**
 * Cabeçalho do chat (cópia do `AgentSwitcherHeader` do Agente Opex, sem troca de agente nem linha do modelo):
 * conversas, nova conversa, configuração (só com `integrations.ai.edit`), expandir e fechar. A marca é o Ícone
 * transparente do Tema, solto (sem chip) e no tom do tema, para caber no tamanho mínimo de 32 px.
 */
export function AssistantHeader({ displayName, canConfigure, listOpen, onToggleList, onNew, maximized, onToggleMaximize, onClose }: AssistantHeaderProps) {
    const router = useRouter()
    return (
        <header className="flex items-center gap-2.5 border-b bg-gradient-to-r from-primary/15 via-transparent to-transparent px-3 py-2.5">
            <AssistantMark tone="auto" className="shrink-0" />
            <div className="min-w-0">
                <p className="truncate text-sm font-semibold leading-tight">{displayName}</p>
                <p className="truncate text-[11px] text-muted-foreground">Assistente do Zaturno</p>
            </div>
            <div className="ml-auto flex shrink-0 items-center gap-0.5">
                <HeaderButton label={listOpen ? "Fechar a lista de conversas" : "Ver conversas"} onClick={onToggleList} active={listOpen}>
                    <History className="h-4 w-4" />
                </HeaderButton>
                <HeaderButton label="Nova conversa" onClick={onNew}>
                    <MessageSquarePlus className="h-4 w-4" />
                </HeaderButton>
                {canConfigure && (
                    <HeaderButton
                        label={`Configurar o ${displayName}`}
                        onClick={() => {
                            router.push(ASSISTANT_SETTINGS_HREF)
                            onClose()
                        }}
                    >
                        <Settings className="h-4 w-4" />
                    </HeaderButton>
                )}
                {onToggleMaximize && (
                    <HeaderButton label={maximized ? "Recolher" : "Expandir"} onClick={onToggleMaximize}>
                        {maximized ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
                    </HeaderButton>
                )}
                <HeaderButton label="Fechar" onClick={onClose}>
                    <X className="h-4 w-4" />
                </HeaderButton>
            </div>
        </header>
    )
}

function HeaderButton({ label, onClick, active, children }: { label: string; onClick: () => void; active?: boolean; children: ReactNode }) {
    return (
        <TooltipProvider delayDuration={300}>
            <Tooltip>
                <TooltipTrigger asChild>
                    <button
                        type="button"
                        onClick={onClick}
                        aria-label={label}
                        aria-pressed={active}
                        className={cn("rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70", active && "bg-muted text-foreground")}
                    >
                        {children}
                    </button>
                </TooltipTrigger>
                <TooltipContent side="bottom">{label}</TooltipContent>
            </Tooltip>
        </TooltipProvider>
    )
}
