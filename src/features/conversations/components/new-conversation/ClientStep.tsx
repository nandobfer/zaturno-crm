"use client"

import { AnimatePresence, motion } from "framer-motion"
import { Ban, Check, Plus } from "lucide-react"
import { fadeUp } from "@/components/motion/presets"
import { Button } from "@/components/ui/button"
import { ClientSearchPicker } from "@/features/clients/components/picker/ClientSearchPicker"
import { toFlowClient, type FlowClient } from "../../hooks/useNewConversationFlow"

interface ClientStepProps {
    selected: FlowClient | null
    /** Escolher já avança (o fluxo só segura o cliente em opt-out). */
    onSelect: (client: FlowClient) => void
    /** "+ Novo cliente" (só com `clients.edit`); `null` = sem o botão. */
    onCreate: (() => void) | null
    /** Motivo de o cadastro estar indisponível (ex.: escopo sem filial). */
    createBlocked: string | null
}

/** Etapa 1: o seletor de clientes do projeto (escopo filial + carteira) ou "+ Novo cliente". */
export function ClientStep({ selected, onSelect, onCreate, createBlocked }: ClientStepProps) {
    const createButton = onCreate && (
        <span title={createBlocked ?? undefined}>
            <Button type="button" variant="outline" size="sm" onClick={onCreate} disabled={createBlocked !== null}>
                <Plus aria-hidden /> Novo cliente
            </Button>
        </span>
    )

    return (
        <div className="space-y-3">
            {createButton && <div className="flex justify-end">{createButton}</div>}
            <ClientSearchPicker
                selectedId={selected?.id ?? null}
                debounceMs={500}
                maxResults={20}
                placeholder="Razão social, nome fantasia, CNPJ/CPF, cidade ou celular"
                onPick={(client) => onSelect(toFlowClient(client))}
                trailing={(client, isSelected) =>
                    client.optOut ? (
                        <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-[10px] font-semibold text-destructive">Opt-out</span>
                    ) : isSelected ? (
                        <Check className="h-4 w-4" aria-label="Selecionado" />
                    ) : (
                        "Selecionar"
                    )
                }
                emptyText="Nenhum cliente encontrado na sua carteira."
                emptyAction={createButton}
            />
            <AnimatePresence initial={false}>
                {selected?.optOut && (
                    <motion.p key="opt-out" variants={fadeUp} initial="hidden" animate="visible" exit="exit" role="alert" className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                        <Ban className="h-4 w-4 shrink-0" aria-hidden /> Cliente em opt-out: não é possível iniciar conversa.
                    </motion.p>
                )}
            </AnimatePresence>
        </div>
    )
}
