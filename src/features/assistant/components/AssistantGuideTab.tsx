"use client"

import { Compass } from "lucide-react"
import { Button } from "@/components/ui/button"

/**
 * Aba do chat com a sessão de um guia de primeiros passos (ZC-24): faixa no topo com o atalho para mostrar o guia na
 * tela de novo (leva à rota do guia, 1º passo da versão ativa, e fecha o chat — igual à lista de sessões).
 */
export function AssistantGuideTabBanner({ title, onShowGuide }: { title: string; onShowGuide: () => void }) {
    return (
        <div data-testid="assistant-guide-banner" className="flex items-center gap-2 border-b bg-primary/5 px-4 py-2">
            <Compass className="h-4 w-4 shrink-0 text-primary" aria-hidden />
            <p className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
                Guia <span className="font-medium text-foreground">«{title}»</span>
            </p>
            <Button type="button" size="sm" variant="outline" className="h-7 text-xs" onClick={onShowGuide}>
                Mostrar o guia na tela
            </Button>
        </div>
    )
}

/** Conversa do guia ainda sem mensagens. */
export function AssistantGuideEmptyChat({ title }: { title: string }) {
    return (
        <div data-testid="assistant-guide-empty" className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
            <Compass className="h-8 w-8 text-primary" aria-hidden />
            <p className="max-w-xs text-sm text-muted-foreground">Este é o guia «{title}». Pergunte o que quiser sobre esta tela ou mostre o guia de novo.</p>
        </div>
    )
}
