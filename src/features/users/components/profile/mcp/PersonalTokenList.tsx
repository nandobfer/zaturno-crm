"use client"

import { AnimatePresence, motion } from "framer-motion"
import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { KeyRound } from "lucide-react"
import { Button } from "@/components/ui/button"
import { listItem } from "@/components/motion/presets"
import { MCP_DOMAIN_LABELS, PERSONAL_TOKEN_ACCESS_LABELS } from "@/features/mcp/constants"
import type { PersonalApiTokenDto } from "@/features/mcp/types"

const day = (iso: string) => format(new Date(iso), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR })

interface Props {
    tokens: PersonalApiTokenDto[]
    canManage: boolean
    onReplace: (token: PersonalApiTokenDto) => void
    onRevoke: (token: PersonalApiTokenDto) => void
}

/** Tokens vigentes: nome, prefixo, acesso, domínios, criado, último uso e validade; com `manage`, gerar outro e revogar. */
export function PersonalTokenList({ tokens, canManage, onReplace, onRevoke }: Props) {
    return (
        <ul className="divide-y" aria-label="Tokens de acesso de agentes">
            <AnimatePresence initial={false}>
                {tokens.map((token) => (
                    <motion.li key={token.id} variants={listItem} initial="hidden" animate="visible" exit="exit" className="flex flex-wrap items-center gap-3 py-2.5">
                        <KeyRound className="h-4 w-4 shrink-0 text-primary" aria-hidden />
                        <div className="min-w-0 flex-1">
                            <p className="flex flex-wrap items-center gap-1.5 text-sm font-medium">
                                {token.nome} <span className="font-mono text-xs text-muted-foreground">{token.prefixo}…</span>
                            </p>
                            <p className="text-xs text-muted-foreground">
                                {PERSONAL_TOKEN_ACCESS_LABELS[token.acesso]} · {token.dominios.length ? token.dominios.map((dominio) => MCP_DOMAIN_LABELS[dominio]).join(", ") : "Todos os domínios"}
                            </p>
                            <p className="text-xs text-muted-foreground">
                                Criado em {day(token.criadoEm)} · {token.ultimoUsoEm ? `usado em ${day(token.ultimoUsoEm)}` : "ainda não usado"} ·{" "}
                                {token.expiraEm ? `expira em ${day(token.expiraEm)}` : "sem expiração"}
                            </p>
                        </div>
                        {canManage && (
                            <div className="flex items-center gap-1">
                                <Button type="button" size="sm" variant="ghost" onClick={() => onReplace(token)}>
                                    Gerar outro
                                </Button>
                                <Button type="button" size="sm" variant="ghost" className="text-destructive" onClick={() => onRevoke(token)}>
                                    Revogar
                                </Button>
                            </div>
                        )}
                    </motion.li>
                ))}
            </AnimatePresence>
        </ul>
    )
}
