"use client"

import type { ReactNode } from "react"
import Link from "next/link"
import { formatDistanceToNowStrict, isAfter } from "date-fns"
import { ptBR } from "date-fns/locale"
import { MessageCircle } from "lucide-react"
import { cn } from "@/lib/utils"
import { ConversationPreviewTimeline } from "@/features/conversations/components/ConversationPreviewTimeline"
import type { ConversationPreviewDto } from "../../types"

interface ConversationPreviewCardProps {
    slug: string
    preview: ConversationPreviewDto | null
    /** Nome exibido para as mensagens do cliente (visualizador de mídia e reações). */
    contactName: string
    optOut: boolean
    startAction?: ReactNode
}

/**
 * Conversa na ficha (FR-028): a mesma linha do tempo do Atendimento, somente leitura e em tempo
 * real, com a situação da janela de 24 h.
 */
export function ConversationPreviewCard({ slug, preview, contactName, optOut, startAction }: ConversationPreviewCardProps) {
    const open = preview?.janelaExpiraEm ? isAfter(new Date(preview.janelaExpiraEm), new Date()) : false
    return (
        <section className="space-y-3 rounded-xl border p-4" aria-labelledby="conversa-title">
            <div className="flex items-center justify-between gap-2">
                <h2 id="conversa-title" className="flex items-center gap-2 text-sm font-semibold">
                    <MessageCircle className="h-4 w-4 text-primary" aria-hidden /> Conversa
                </h2>
                {preview && (
                    <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-semibold", open ? "bg-janela-aberta/15 text-janela-aberta" : "bg-muted text-janela-fechada")}>
                        {open ? `Janela aberta · fecha em ${formatDistanceToNowStrict(new Date(preview.janelaExpiraEm!), { locale: ptBR })}` : "Janela de 24 h fechada"}
                    </span>
                )}
            </div>
            {!preview ? (
                <div className="space-y-2">
                    <p className="text-xs text-muted-foreground">Nenhuma conversa com este cliente.</p>
                    {startAction}
                </div>
            ) : (
                <>
                    <ConversationPreviewTimeline conversationId={preview.conversationId} contactName={contactName} optOut={optOut} className="h-[420px]" />
                    <Link href={`/${slug}/atendimento?conversa=${preview.conversationId}`} className="text-xs font-medium text-primary hover:underline">
                        Abrir no atendimento
                    </Link>
                </>
            )}
        </section>
    )
}
