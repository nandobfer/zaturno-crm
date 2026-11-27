"use client"

import { AnimatePresence, motion } from "framer-motion"
import { AlertTriangle } from "lucide-react"
import { PageHeader, type PageBack } from "@/features/layout/components/PageHeader"
import { INTEGRATIONS_BASE_PATH, type IntegrationDef } from "@/lib/integrations/catalog"
import { formatLogTimestamp } from "@/lib/integrations/log-format"
import type { IntegrationDetailDto } from "../../types"
import { IntegrationStatusDot } from "../IntegrationBadges"
import { DebugToggleButton } from "./DebugToggleButton"

interface DetailHeaderProps {
    def: IntegrationDef
    data: IntegrationDetailDto
    hasAnySecret: boolean
    /** Botão de voltar à esquerda do título (ex.: provedor de IA → lista de provedores); as demais integrações não usam. */
    back?: PageBack
}

/**
 * Cabeçalho (`PageHeader`: trilha, botão de voltar opcional, nome, status, última alteração, botão dos logs de debug à
 * direita) e aviso de chave de criptografia ausente.
 */
export function DetailHeader({ def, data, hasAnySecret, back }: DetailHeaderProps) {
    return (
        <>
            <PageHeader
                title={def.name}
                titleAdornment={<IntegrationStatusDot health={data.health} />}
                description={def.description}
                trail={{ label: "Integrações", href: INTEGRATIONS_BASE_PATH }}
                back={back}
                actions={<DebugToggleButton />}
            >
                {data.updatedAt && <p className="text-xs text-muted-foreground">Última alteração em {formatLogTimestamp(data.updatedAt).slice(0, 16)}</p>}
            </PageHeader>

            <AnimatePresence>
                {hasAnySecret && !data.encryptionKeyConfigured && (
                    <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: "auto" }}
                        exit={{ opacity: 0, height: 0 }}
                        className="flex items-start gap-2 rounded-lg border border-[color-mix(in_oklab,var(--sp-text-warning)_35%,transparent)] bg-warning p-3 text-sm text-warning"
                    >
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                        Chave de criptografia ausente no servidor (INTEGRATIONS_ENCRYPTION_KEY). Os campos privados continuam
                        sendo lidos do .env e não podem ser alterados por aqui.
                    </motion.div>
                )}
            </AnimatePresence>
        </>
    )
}
