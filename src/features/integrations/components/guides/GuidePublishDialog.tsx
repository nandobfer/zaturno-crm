"use client"

import { useState } from "react"
import { Alert } from "@/components/zaturno/alert"
import { Button } from "@/components/zaturno/button"
import { Modal } from "@/components/zaturno/modal"
import { Switch } from "@/components/zaturno/switch"
import { TextArea } from "@/components/zaturno/textarea"
import { GUIDE_LIMITS, GUIDE_MESSAGES } from "@/features/guides/constants"
import type { GuideContent } from "@/features/guides/schemas"
import { usePublishGuide } from "@/features/guides/hooks/useGuidesAdmin"
import type { GuideDetailDto } from "@/features/guides/types"
import { sameGuideContent } from "./guide-form"

interface GuidePublishDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    detail: GuideDetailDto
    content: () => GuideContent
    onPublished: () => void
}

/**
 * Publicar (ZC-24): nota opcional e "Mostrar de novo para quem já viu" (desligado: quem já viu não vê a versão nova
 * sozinho; ligado: aparece uma vez na próxima visita). Conteúdo igual ao vigente não publica.
 */
export function GuidePublishDialog({ open, onOpenChange, detail, content, onPublished }: GuidePublishDialogProps) {
    const publish = usePublishGuide(detail.id)
    const [notas, setNotas] = useState("")
    const [reexibir, setReexibir] = useState(false)
    const conteudo = open ? content() : null
    const unchanged = sameGuideContent(conteudo, detail.vigente?.conteudo)
    const next = (detail.historico[0]?.versao ?? 0) + 1

    const confirm = async () => {
        if (!conteudo || unchanged) return
        const done = await publish.mutateAsync({ rev: detail.rev, notas, reexibir, conteudo }).then(() => true, () => false)
        if (!done) return
        setNotas("")
        setReexibir(false)
        onPublished()
        onOpenChange(false)
    }

    return (
        <Modal
            open={open}
            onOpenChange={onOpenChange}
            title={`Publicar a versão ${next}?`}
            description="A versão nova vira a vigente e vale na próxima abertura do guia. Versões publicadas não mudam."
            footer={
                <>
                    <Button type="button" appearance="subtle" onClick={() => onOpenChange(false)}>
                        Cancelar
                    </Button>
                    <Button type="button" appearance="primary" disabled={unchanged} isLoading={publish.isPending} onClick={() => void confirm()}>
                        Publicar versão {next}
                    </Button>
                </>
            }
        >
            <div className="flex flex-col gap-200">
                {unchanged && <Alert appearance="warning">{GUIDE_MESSAGES.unchanged}</Alert>}
                <TextArea label="Resumo das mudanças (opcional)" value={notas} onChange={(event) => setNotas(event.target.value)} maxLength={GUIDE_LIMITS.notas} showCount rows={3} />
                <Switch
                    label="Mostrar de novo para quem já viu"
                    helperText="Ligado, a versão aparece uma vez na próxima visita de quem já viu o guia."
                    checked={reexibir}
                    onCheckedChange={setReexibir}
                />
            </div>
        </Modal>
    )
}
