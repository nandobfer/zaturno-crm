"use client"

import { useEffect, useMemo, useState } from "react"
import { Skeleton } from "@/components/ui/skeleton"
import { ErrorState } from "@/components/feedback/ErrorState"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { whatsAppWebInstanceHref } from "@/features/whatsapp/constants"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { useConversation, useMarkConversationRead } from "../hooks/useConversations"
import { useConversationRealtime } from "../hooks/useConversationRealtime"
import { useConversationTimeline } from "../hooks/useConversationTimeline"
import { inputFromMessage, useRetryMessage, useSendMessage } from "../hooks/useSendMessage"
import { useSendAttachments } from "../hooks/useSendAttachments"
import { useReactToMessage } from "../hooks/useReactToMessage"
import { useManualOptOut, useReleaseConversation, useTakeConversation } from "../hooks/useTakeConversation"
import { useAssignConversation } from "../hooks/useAssignConversation"
import { useCloseOnLostAccess } from "../hooks/useCloseOnLostAccess"
import type { MessageDto } from "../types"
import { evaluateComposer } from "../utils/composer-guards"
import { isTempId } from "../utils/timeline"
import { ChatHeader } from "./ChatHeader"
import { AssignConversationDialog } from "./AssignConversationDialog"
import { CampaignRulesBanner } from "./CampaignRulesBanner"
import { ClientSidePanel } from "./ClientSidePanel"
import { ClientDockedPanel } from "./client-panel/ClientDockedPanel"
import { useClientPanelControls } from "../hooks/useClientPanelControls"
import type { ClientPanelSize } from "../hooks/useClientPanelLayout"
import { CHAT_HEADER_HEIGHT } from "./chat-layout"
import { ConversationWorkspace } from "./ConversationWorkspace"
import { MediaViewer } from "./MediaViewer"
import { LinkContactDialog } from "./LinkContactDialog"
import { MessageTimeline } from "./MessageTimeline"
import { OptOutConfirmDialog } from "./OptOutConfirmDialog"
import { UnidentifiedContactBanner } from "./UnidentifiedContactBanner"

interface ConversationViewProps {
    conversationId: string
    onBack: () => void
    /** Troca de conversa (ex.: vínculo que mesclou com a conversa já existente do cliente). */
    onSelect: (conversationId: string) => void
    /** Painel do cliente aberto (`?painel=cliente`, controlado pelo `InboxView`). */
    panelOpen: boolean
    onPanelOpenChange: (open: boolean) => void
    /**
     * Formato do painel: `true` = coluna ao lado da conversa; `false` = modal; `null` =
     * largura ainda desconhecida (hidratação), sem painel para não piscar o modal.
     */
    docked: boolean | null
    /** Largura arrastável da coluna do painel e seus limites. */
    panelSize: ClientPanelSize
    /**
     * Avisa se a conversa está aberta de fato (com cabeçalho e painel). Carregando ou em erro, o
     * `InboxView` não recolhe a lista, para a pessoa nunca ficar sem saída.
     */
    onReadyChange?: (conversationId: string, ready: boolean) => void
}

/** Conversa aberta: cabeçalho, aviso de não identificado, linha do tempo e compositor. */
export function ConversationView({ conversationId, onBack, onSelect, panelOpen, onPanelOpenChange, docked, panelSize, onReadyChange }: ConversationViewProps) {
    const slug = useCompanySlug()
    const { can, userId } = usePermissions()
    const detail = useConversation(conversationId)
    const timeline = useConversationTimeline(conversationId)
    const send = useSendMessage(conversationId)
    const retry = useRetryMessage(conversationId)
    const attachments = useSendAttachments(conversationId)
    const react = useReactToMessage(conversationId, userId ?? null)
    // Resposta em andamento presa à conversa: trocar de conversa a descarta.
    const [reply, setReply] = useState<{ conversationId: string; message: MessageDto } | null>(null)
    const replyTo = reply?.conversationId === conversationId ? reply.message : null
    const setReplyTo = (message: MessageDto | null) => setReply(message ? { conversationId, message } : null)
    const [viewerId, setViewerId] = useState<string | null>(null)
    const take = useTakeConversation()
    const release = useReleaseConversation()
    const optOut = useManualOptOut()
    const assign = useAssignConversation()
    const [assignOpen, setAssignOpen] = useState(false)
    const markRead = useMarkConversationRead()
    const { panelButtonRef, openPanel, closePanel } = useClientPanelControls(panelOpen, docked, onPanelOpenChange)
    const [linkOpen, setLinkOpen] = useState(false)
    const [confirmOptOut, setConfirmOptOut] = useState(false)
    useConversationRealtime(conversationId)
    // Transferida e fora da carteira de quem a via: fecha com aviso.
    const lost = useCloseOnLostAccess(detail, onBack)

    const conversation = detail.data
    const unread = conversation?.naoLidas ?? 0
    // Fotos e vídeos da conversa, na ordem, para o visualizador em tela cheia.
    const visualMedia = useMemo(
        () => timeline.items.filter((item): item is MessageDto => item.kind === "message" && item.tipo === "media" && ["image", "video"].includes(item.conteudo.midia?.mediaType ?? "")),
        [timeline.items],
    )
    // Mesma condição que leva à tela completa abaixo (fora do esqueleto e do erro).
    const ready = !detail.isLoading && !lost && !detail.isError && Boolean(conversation)
    useEffect(() => {
        onReadyChange?.(conversationId, ready)
    }, [conversationId, ready, onReadyChange])
    useEffect(() => () => onReadyChange?.(conversationId, false), [conversationId, onReadyChange])
    const { mutate: markAsRead } = markRead
    useEffect(() => {
        if (unread > 0) markAsRead(conversationId)
    }, [conversationId, unread, markAsRead])

    const guard = useMemo(
        () =>
            evaluateComposer({
                currentUserId: userId ?? "",
                responsavelId: conversation?.responsavelId ?? null,
                responsavelNome: conversation?.responsavelNome,
                canReplyOthers: can("conversations.reply_others"),
                optOut: conversation?.optOut ?? false,
                hasConversation: true,
                janelaExpiraEm: conversation?.janelaExpiraEm ?? null,
                numero: conversation ? conversation.numero : undefined,
            }),
        [conversation, userId, can],
    )

    if (detail.isLoading || lost) {
        return (
            <div className="flex h-full flex-col" aria-busy="true">
                <Skeleton className={`${CHAT_HEADER_HEIGHT} w-full rounded-none`} />
                <div className="wa-chat-bg flex-1" />
            </div>
        )
    }
    if (detail.isError || !conversation) return <ErrorState title="Não foi possível abrir a conversa" onRetry={() => void detail.refetch()} />

    // Sem responsável, responder assume: com `take` ou, com o agente atendendo, `reply_others`.
    const canTakeByReplying = can("conversations.take") || (conversation.agente === "atendendo" && can("conversations.reply_others"))
    const canRespond = can("conversations.reply") && (Boolean(conversation.responsavelId) || canTakeByReplying)
    const handleRetry = (message: MessageDto) => {
        if (!isTempId(message.id)) return retry.mutate(message.id)
        // Anexo que nem chegou ao storage: sobe de novo o arquivo guardado em memória.
        if (attachments.retry(message.id)) return
        const input = inputFromMessage(message, message.citada?.id)
        if (input) send.mutate({ input, replaceId: message.id, citada: message.citada })
    }
    const canInteract = guard.canSendText && canRespond

    return (
        <div className="flex h-full min-h-0">
        <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col">
            <ChatHeader
                slug={slug}
                conversation={conversation}
                currentUserId={userId}
                canTake={can("conversations.take")}
                canOptOut={can("conversations.opt_out")}
                canAssign={can("conversations.assign")}
                pending={take.isPending || release.isPending || assign.isPending}
                onTake={() => take.mutate({ conversationId })}
                onRelease={() => release.mutate({ conversationId })}
                onAssign={() => setAssignOpen(true)}
                onOpenPanel={openPanel}
                panelOpen={panelOpen && docked !== null}
                onClosePanel={closePanel}
                panelButtonRef={panelButtonRef}
                onOptOut={() => setConfirmOptOut(true)}
                onBack={onBack}
            />
            {conversation.naoIdentificado && <UnidentifiedContactBanner canLink={can("clients.edit")} onLink={() => setLinkOpen(true)} />}
            <CampaignRulesBanner conversationId={conversationId} />
            <ConversationWorkspace
                conversationId={conversationId}
                clientName={conversation.razaoSocial}
                clientId={conversation.clientId}
                contactName={conversation.nome}
                guard={guard}
                canReply={canRespond}
                canSendTemplate={can("conversations.send_template")}
                replyTo={replyTo}
                onCancelReply={() => setReplyTo(null)}
                onSend={(input, citada) => send.mutate({ input, citada })}
                attachments={attachments}
                reconnectHref={conversation.numero?.canal === "web" && can("settings.whatsapp.edit") ? whatsAppWebInstanceHref(slug, conversation.numero.id) : null}
            >
            <MessageTimeline
                items={timeline.items}
                conversationId={conversationId}
                contactName={conversation.nome}
                currentUserId={userId ?? null}
                canInteract={canInteract}
                onReply={setReplyTo}
                onReact={(message, emoji) => react.mutate({ message, emoji })}
                onOpenMedia={(message) => setViewerId(message.id)}
                isLoading={timeline.isLoading}
                isError={timeline.isError}
                onRetryLoad={() => void timeline.refetch()}
                hasOlder={timeline.hasNextPage}
                loadingOlder={timeline.isFetchingNextPage}
                onLoadOlder={() => void timeline.fetchNextPage()}
                optOut={conversation.optOut}
                canRetry={guard.canSendText && can("conversations.reply")}
                onRetryMessage={handleRetry}
            />
            </ConversationWorkspace>
        </div>
            {docked && <ClientDockedPanel slug={slug} clientId={conversation.clientId} conversationId={conversation.id} contactId={conversation.contactId} open={panelOpen} onClose={closePanel} {...panelSize} />}
            <MediaViewer conversationId={conversationId} items={visualMedia} openId={viewerId} onOpenChange={setViewerId} contactName={conversation.nome} />
            {docked === false && (
                <ClientSidePanel slug={slug} clientId={conversation.clientId} conversationId={conversation.id} contactId={conversation.contactId} open={panelOpen} onOpenChange={onPanelOpenChange} />
            )}
            {conversation.naoIdentificado && (
                <LinkContactDialog
                    open={linkOpen}
                    onOpenChange={setLinkOpen}
                    contactId={conversation.contactId}
                    onLinked={(result) => {
                        if (result.conversationId && result.conversationId !== conversationId) onSelect(result.conversationId)
                    }}
                />
            )}
            <AssignConversationDialog
                open={assignOpen}
                onOpenChange={setAssignOpen}
                conversation={conversation}
                pending={assign.isPending}
                onConfirm={(seller) => {
                    // Resposta otimista: o diálogo fecha e o responsável já muda; falha volta com toast.
                    setAssignOpen(false)
                    assign.mutate({ conversationId, responsavelId: seller.id, responsavelNome: seller.nome })
                }}
            />
            <OptOutConfirmDialog
                open={confirmOptOut}
                onOpenChange={setConfirmOptOut}
                name={conversation.razaoSocial ?? conversation.nome}
                pending={optOut.isPending}
                onConfirm={() =>
                    conversation.clientId &&
                    optOut.mutate({ clientId: conversation.clientId, conversationId }, { onSuccess: () => setConfirmOptOut(false) })
                }
            />
        </div>
    )
}
