"use client"

import { AnimatePresence, motion } from "framer-motion"
import { Building2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { fadeUp } from "@/components/motion/presets"
import { ClientSearchPicker } from "@/features/clients/components/picker/ClientSearchPicker"

export interface PickedClient {
    id: string
    nome: string
}

interface ClientFieldProps {
    value: PickedClient | null
    onChange: (client: PickedClient | null) => void
    /** Cliente fixo (aberto pela ficha ou pela Minha carteira): sem "Trocar". */
    locked?: boolean
    invalid?: boolean
}

/**
 * Campo Cliente dos formulários de tarefa e compromisso: o escolhido ou a busca compartilhada de clientes.
 *
 * `contain-inline-size` + `min-w-0`: o nome do cliente escolhido é texto livre e, mesmo cortado com
 * `truncate`, continua contando a largura inteira para o `min-content` dos ancestrais. Sem a
 * contenção, um nome longo alarga o `grid` do `DialogContent` e os campos vazam do modal. No ramo
 * de busca a contenção já vem do próprio `ClientSearchPicker`.
 */
export function ClientField({ value, onChange, locked = false, invalid = false }: ClientFieldProps) {
    return (
        <div className="min-w-0 contain-inline-size">
            <AnimatePresence mode="wait" initial={false}>
                {value ? (
                    <motion.div key="picked" variants={fadeUp} initial="hidden" animate="visible" exit="exit" className="flex items-center justify-between gap-3 rounded-md border bg-muted/30 px-3 py-2">
                        <span className="flex min-w-0 flex-1 items-center gap-2 text-sm font-medium">
                            <Building2 className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                            <span className="truncate" title={value.nome}>
                                {value.nome}
                            </span>
                        </span>
                        {!locked && (
                            <Button type="button" size="sm" variant="ghost" className="shrink-0" onClick={() => onChange(null)}>
                                Trocar
                            </Button>
                        )}
                    </motion.div>
                ) : (
                    <motion.div key="search" variants={fadeUp} initial="hidden" animate="visible" exit="exit" className={invalid ? "rounded-md ring-1 ring-destructive ring-offset-4 ring-offset-background" : undefined}>
                        <ClientSearchPicker emptyText="Nenhum cliente encontrado" maxResults={6} onPick={(client) => onChange({ id: client.id, nome: client.razaoSocial })} />
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    )
}
