"use client"

import { motion } from "framer-motion"
import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { KeyRound } from "lucide-react"
import { Button, IconButton } from "@/components/zaturno/button"
import { Lozenge } from "@/components/zaturno/lozenge"
import { listItem } from "@/components/motion/presets"
import type { AiApiKeyDto } from "../../api-keys"

const day = (iso: string) => format(new Date(iso), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR })

interface ApiKeyItemProps {
    apiKey: AiApiKeyDto
    /** Há outras chaves: a em uso só pode ser removida depois de escolher outra. */
    hasOthers: boolean
    canEdit: boolean
    onUse: () => void
    onEdit: () => void
    onRemove: () => void
}

/** Uma chave do chaveiro: nome, situação "Em uso" e as ações (usar esta, editar, remover). */
export function ApiKeyItem({ apiKey, hasOthers, canEdit, onUse, onEdit, onRemove }: ApiKeyItemProps) {
    const blockRemoval = apiKey.active && hasOthers
    return (
        <motion.li layout="position" variants={listItem} initial="hidden" animate="visible" exit="exit" className="flex flex-wrap items-center gap-3 py-2.5" aria-label={`Chave ${apiKey.name}${apiKey.active ? " (em uso)" : ""}`}>
            <KeyRound className={apiKey.active ? "h-4 w-4 shrink-0 text-icon-brand" : "h-4 w-4 shrink-0 text-icon-subtle"} aria-hidden />
            <div className="min-w-0 flex-1 space-y-0.5">
                <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                    <span className="truncate">{apiKey.name}</span>
                    {apiKey.active && <Lozenge appearance="success">Em uso</Lozenge>}
                </p>
                <p className="text-xs text-subtle">
                    Criada em {day(apiKey.createdAt)}
                    {apiKey.updatedAt !== apiKey.createdAt ? ` · atualizada em ${day(apiKey.updatedAt)}` : ""}
                </p>
            </div>
            {canEdit && (
                <div className="flex items-center gap-1">
                    {!apiKey.active && (
                        <Button type="button" size="sm" onClick={onUse}>
                            Usar esta chave
                        </Button>
                    )}
                    <IconButton icon="pencil" label={`Editar ${apiKey.name}`} onClick={onEdit} />
                    <IconButton icon="trash-2" appearance="danger-subtle" label={blockRemoval ? `${apiKey.name} está em uso: escolha outra chave antes de remover` : `Remover ${apiKey.name}`} onClick={onRemove} disabled={blockRemoval} />
                </div>
            )}
        </motion.li>
    )
}
