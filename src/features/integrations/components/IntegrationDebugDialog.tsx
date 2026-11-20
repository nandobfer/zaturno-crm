"use client"

import { AnimatePresence, motion } from "framer-motion"
import { IconButton } from "@/components/zaturno/button"
import { Modal, ModalClose, titleClasses } from "@/components/zaturno/modal"
import { getIntegrationDef, type IntegrationId } from "@/lib/integrations/catalog"
import { dialogPanelMotion } from "@/features/cadastros/motion/dialog-panel-motion"
import { isSearchEscape } from "./DebugSearchBar"
import { IntegrationDebugConsole } from "./IntegrationDebugConsole"

interface IntegrationDebugDialogProps {
    integrationId: IntegrationId | null
    onOpenChange: (open: boolean) => void
}

const DESCRIPTION = "Chamadas, eventos e etapas da integração, iguais aos do console do servidor."

/**
 * Barra: título à esquerda; "Tempo real" → Testar → Atualizar → Fechar à direita, no mesmo
 * alinhamento. O console inteiro vai no `header` do Modal (no lugar do título e do Fechar do DS):
 * a barra e o terminal dividem o estado do console, e o `header` e o corpo do Modal são irmãos.
 * O título e a descrição do Modal ficam só para leitor de tela; os da barra são a cópia visível.
 *
 * Sem Maximizar (só no formulário da integração). Esc: com texto na busca, limpa a busca; senão, fecha.
 */
export function IntegrationDebugDialog({ integrationId, onOpenChange }: IntegrationDebugDialogProps) {
    const title = integrationId ? `Logs — ${getIntegrationDef(integrationId).name}` : "Logs"
    return (
        <Modal
            open={integrationId !== null}
            onOpenChange={onOpenChange}
            size="xl"
            title={title}
            description={DESCRIPTION}
            className="overflow-hidden"
            onEscapeKeyDown={(event) => {
                // Esse Esc é da busca (limpar o campo), não do modal.
                if (isSearchEscape(event)) event.preventDefault()
            }}
            header={
                <AnimatePresence mode="wait">
                    {integrationId && (
                        <motion.div key={integrationId} {...dialogPanelMotion} className="p-6">
                            <IntegrationDebugConsole
                                integrationId={integrationId}
                                consoleClassName="h-[60vh]"
                                title={
                                    <h2 aria-hidden="true" className={titleClasses}>
                                        {title}
                                    </h2>
                                }
                                description={<p aria-hidden="true">{DESCRIPTION}</p>}
                                actions={
                                    <ModalClose>
                                        <IconButton icon="x" label="Fechar" size="sm" />
                                    </ModalClose>
                                }
                            />
                        </motion.div>
                    )}
                </AnimatePresence>
            }
        />
    )
}
