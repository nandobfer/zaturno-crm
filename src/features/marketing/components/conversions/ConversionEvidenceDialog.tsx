"use client"

import { useState } from "react"
import { MessageSquare } from "lucide-react"
import { toast } from "sonner"
import { ErrorState } from "@/components/feedback/ErrorState"
import { Alert } from "@/components/zaturno/alert"
import { Button } from "@/components/zaturno/button"
import { Modal } from "@/components/zaturno/modal"
import { RadioGroup } from "@/components/zaturno/radio-group"
import { Select } from "@/components/zaturno/select"
import { Skeleton } from "@/components/zaturno/skeleton"
import { apiErrorMessage } from "@/lib/api"
import { EVIDENCE_CHANNEL_LABELS, type EvidenceChannel } from "../../conversions/destinations/meta/constants"
import { evidenceSaveSchema } from "../../conversions/destinations/meta-whatsapp/schemas"
import type { ConversionEvidenceDto } from "../../conversions/destinations/meta-whatsapp/types"
import { useConversionEvidence, useSaveEvidence } from "../../hooks/useMetaDeliveries"
import { formatWhen } from "./ConversionStatus"

/** Onde o resultado aconteceu: no WhatsApp, exige a mensagem do cliente (ZC-100); nos demais, basta o canal (ZC-99). */
export function ConversionEvidenceDialog({ leadId, conversionId, onClose }: { leadId: string; conversionId: string; onClose: () => void }) {
    const [chosen, setChosen] = useState<EvidenceChannel | null>(null)
    const [conversationId, setConversationId] = useState("")
    const [messageId, setMessageId] = useState("")
    const [interactionId, setInteractionId] = useState("")
    const evidence = useConversionEvidence(leadId, conversionId, conversationId)
    const save = useSaveEvidence(leadId, conversionId)
    const { data } = evidence
    const [channels, setChannels] = useState(data?.canais ?? [])
    // As opções não somem enquanto a conversa escolhida carrega.
    if (data && data.canais !== channels) setChannels(data.canais)
    // Sem WhatsApp entre as opções, nada vem marcado: o canal é sempre uma escolha da pessoa.
    const canal = chosen ?? (channels.includes("whatsapp") ? "whatsapp" : null)
    const input = evidenceSaveSchema.safeParse(canal === "whatsapp" ? { canal, conversationId, messageId, interactionId } : { canal })

    const confirm = async () => {
        if (!input.success) return
        try {
            await save.mutateAsync(input.data)
            toast.success("Comprovação registrada")
            onClose()
        } catch (error) {
            toast.error(apiErrorMessage(error, "Não foi possível registrar a comprovação."))
        }
    }
    return (
        <Modal
            open
            onOpenChange={(open) => !open && !save.isPending && onClose()}
            icon={MessageSquare}
            title="Onde o resultado aconteceu?"
            description="O canal decide por qual vínculo o resultado sai. O texto das mensagens não é enviado."
            footer={
                <>
                    <Button type="button" disabled={save.isPending} onClick={onClose}>
                        Cancelar
                    </Button>
                    <Button type="button" appearance="primary" disabled={!input.success || !data?.editavel} isLoading={save.isPending} onClick={() => void confirm()}>
                        Confirmar
                    </Button>
                </>
            }
        >
            {evidence.isError ? (
                <ErrorState title="Não foi possível carregar a comprovação" description={apiErrorMessage(evidence.error, "Tente novamente.")} onRetry={() => void evidence.refetch()} />
            ) : !data && !conversationId ? (
                <Skeleton shape="rect" height="12rem" />
            ) : data && !data.editavel ? (
                <Alert appearance="information">Este resultado já foi enviado, aguarda conferência ou não vale mais. A comprovação não pode mudar.</Alert>
            ) : (
                <div className="space-y-4">
                    {data?.atual && (
                        <Alert appearance="information">
                            Registrado como {EVIDENCE_CHANNEL_LABELS[data.atual.canal]} em {formatWhen(data.atual.confirmadaEm)}
                            {data.atual.confirmadaPorNome ? ` por ${data.atual.confirmadaPorNome}` : ""}. Confirmar de novo substitui.
                        </Alert>
                    )}
                    <RadioGroup label="Canal do resultado" required options={channels.map((value) => ({ value, label: EVIDENCE_CHANNEL_LABELS[value] }))} value={canal ?? ""} onValueChange={(value) => setChosen(value as EvidenceChannel)} />
                    {canal !== "whatsapp" ? (
                        <Alert appearance="information">O resultado não é enviado à Meta Ads — WhatsApp. Só sai pela Meta Ads se houver um vínculo com este evento.</Alert>
                    ) : (
                        <References
                            data={data}
                            conversationId={conversationId}
                            messageId={messageId}
                            interactionId={interactionId}
                            onConversation={(id) => {
                                setConversationId(id)
                                setMessageId("")
                                setInteractionId("")
                            }}
                            onMessage={setMessageId}
                            onInteraction={setInteractionId}
                        />
                    )}
                </div>
            )}
        </Modal>
    )
}

interface ReferencesProps {
    data: ConversionEvidenceDto | undefined
    conversationId: string
    messageId: string
    interactionId: string
    onConversation: (id: string) => void
    onMessage: (id: string) => void
    onInteraction: (id: string) => void
}

function References({ data, conversationId, messageId, interactionId, onConversation, onMessage, onInteraction }: ReferencesProps) {
    const [conversations, setConversations] = useState(data?.conversas ?? [])
    // A lista não some enquanto a conversa escolhida carrega.
    if (data && data.conversas !== conversations) setConversations(data.conversas)
    if (data && conversations.length === 0) return <Alert appearance="warning">Nenhuma conversa em número oficial ao seu alcance para este contato.</Alert>
    const chosen = data?.interacoes.find((item) => item.id === interactionId)
    const messages = (data?.mensagens ?? []).filter((item) => !chosen || item.enviadaEm >= chosen.ocorridaEm)
    return (
        <>
            <Select label="Conversa" isRequired options={conversations.map((item) => ({ value: item.id, label: item.ultimaMensagemEm ? `${item.numero} · ${formatWhen(item.ultimaMensagemEm)}` : item.numero }))} value={conversationId} onValueChange={onConversation} />
            {conversationId && data && data.interacoes.length === 0 ? (
                <Alert appearance="warning">Esta conversa não tem um anúncio identificado antes do resultado.</Alert>
            ) : conversationId ? (
                <>
                    <Select
                        label="Anúncio que abriu a conversa"
                        isRequired
                        isLoading={!data}
                        options={(data?.interacoes ?? []).map((item) => ({ value: item.id, label: `${item.label} · ${formatWhen(item.ocorridaEm)}` }))}
                        value={interactionId}
                        onValueChange={(id) => {
                            onInteraction(id)
                            onMessage("")
                        }}
                    />
                    <Select label="Mensagem em que o cliente confirmou" isRequired isLoading={!data} disabled={!interactionId} options={messages.map((item) => ({ value: item.id, label: `${formatWhen(item.enviadaEm)} · ${item.texto}` }))} value={messageId} onValueChange={onMessage} helperText="São as 50 mensagens mais recentes do cliente até o resultado." />
                </>
            ) : null}
        </>
    )
}
