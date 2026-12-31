"use client"

import { useState } from "react"
import { motion } from "framer-motion"
import { CircleCheck, CircleX, FlaskConical } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/zaturno/button"
import { Modal } from "@/components/zaturno/modal"
import { TextField } from "@/components/zaturno/text-field"
import { apiErrorMessage } from "@/lib/api"
import { useTestButton } from "../../hooks/useMarketingSites"
import { SITE_LIMITS } from "../../sites/constants"
import type { MarketingSiteDto, WhatsAppButtonDto } from "../../sites/types"
import { WhatsAppButtonPreview } from "./WhatsAppButtonPreview"

/** Teste local do botão: mostra a mensagem e o link, sem abrir o WhatsApp nem emitir referência. */
export function WhatsAppButtonTestDialog({ site, item, onClose }: { site: MarketingSiteDto; item: WhatsAppButtonDto; onClose: () => void }) {
    const test = useTestButton()
    const [texto, setTexto] = useState("")
    return (
        <Modal
            open
            onOpenChange={(open) => !open && onClose()}
            icon={FlaskConical}
            title={`Testar ${item.nome}`}
            description="A referência é de exemplo. Nada é gravado, enviado ou aberto."
            footer={
                <>
                    <Button type="button" onClick={onClose}>
                        Fechar
                    </Button>
                    <Button type="submit" form="marketing-button-test" appearance="primary" isLoading={test.isPending}>
                        Testar
                    </Button>
                </>
            }
        >
            <form
                id="marketing-button-test"
                noValidate
                className="space-y-4"
                onSubmit={(event) => {
                    event.preventDefault()
                    test.mutate({ siteId: site.id, buttonId: item.id, texto }, { onError: (error) => toast.error(apiErrorMessage(error, "Não foi possível testar.")) })
                }}
            >
                <TextField label="Texto que já está no link do site" helperText="Opcional. Vazio, vale a mensagem do cadastro." maxLength={SITE_LIMITS.mensagemWhatsapp} value={texto} onChange={(event) => setTexto(event.target.value)} />
                {test.data && (
                    <motion.div className="space-y-3" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }} role="status">
                        <WhatsAppButtonPreview mensagem={test.data.mensagem} link={test.data.link} />
                        <ul className="space-y-2 text-sm">
                            {test.data.verificacoes.map((check) => (
                                <li key={check.texto} className="flex items-start gap-2">
                                    {check.ok ? <CircleCheck className="mt-0.5 size-4 shrink-0 text-icon-success" aria-label="Certo" /> : <CircleX className="mt-0.5 size-4 shrink-0 text-icon-danger" aria-label="A corrigir" />}
                                    <span>{check.texto}</span>
                                </li>
                            ))}
                        </ul>
                    </motion.div>
                )}
            </form>
        </Modal>
    )
}
