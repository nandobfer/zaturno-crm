"use client"

import Link from "next/link"
import { motion, useReducedMotion } from "framer-motion"
import { ArrowRight, Building2, Plus } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { fadeUp } from "@/components/motion/presets"

export const NEW_COMPANY_HREF = "/administracao/empresas/nova"

interface HubEmptyStateProps {
    /**
     * `none`: nenhuma empresa cadastrada; `no-access`: há empresas, mas nenhum CRM ativo liberado para a pessoa;
     * `no-crm`: sem `companies.view` (o total do cadastro é desconhecido), só que a pessoa não tem CRM liberado.
     */
    reason: "none" | "no-access" | "no-crm"
    canEdit: boolean
}

/**
 * Hub sem nenhum cartão (#12): ilustração com o prédio em anéis, título, texto e a ação. Sem empresas cadastradas,
 * "Criar a primeira empresa" (com `companies.edit`); com empresas, mas nenhuma acessível, "Ver empresas".
 */
export function HubEmptyState({ reason, canEdit }: HubEmptyStateProps) {
    const reduceMotion = useReducedMotion()
    const none = reason === "none"
    const unknown = reason === "no-crm"
    return (
        <motion.section
            variants={fadeUp}
            initial="hidden"
            animate="visible"
            aria-labelledby="hub-vazio"
            className="relative overflow-hidden rounded-xl border border-dashed border-border bg-card px-6 py-14 text-center shadow-sm"
        >
            <div className="relative mx-auto mb-6 flex h-28 w-28 items-center justify-center" aria-hidden>
                <motion.span
                    className="absolute inset-0 rounded-full bg-primary/10"
                    initial={{ scale: reduceMotion ? 1 : 0.6, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ duration: 0.3, ease: "easeOut" }}
                />
                <motion.span
                    className="absolute inset-4 rounded-full bg-primary/15"
                    initial={{ scale: reduceMotion ? 1 : 0.6, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ duration: 0.3, delay: reduceMotion ? 0 : 0.06, ease: "easeOut" }}
                />
                <span className="relative flex h-14 w-14 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-md">
                    <Building2 className="h-7 w-7" />
                </span>
            </div>
            <h2 id="hub-vazio" className="text-lg font-semibold text-foreground">
                {none ? "Nenhuma empresa cadastrada" : unknown ? "Nenhum CRM liberado" : "Nenhum CRM ativo liberado para você"}
            </h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
                {none
                    ? canEdit
                        ? "Cadastre a primeira empresa para começar. Cada empresa é um CRM com a própria identidade visual."
                        : "Ainda não há empresas. Peça a quem cadastra empresas para criar a primeira."
                    : unknown
                      ? "Você ainda não tem acesso a nenhum CRM. Fale com o administrador do grupo."
                      : "As empresas cadastradas estão inativas ou fora do seu acesso. Veja o cadastro para ativar ou ajustar."}
            </p>
            {none && canEdit && (
                <Button asChild appearance="primary" className="mt-6">
                    <Link href={NEW_COMPANY_HREF}>
                        <Plus className="h-4 w-4" aria-hidden />
                        Criar a primeira empresa
                    </Link>
                </Button>
            )}
            {reason === "no-access" && (
                <Button asChild className="mt-6">
                    <Link href="/administracao/empresas">
                        Ver empresas
                        <ArrowRight className="h-4 w-4" aria-hidden />
                    </Link>
                </Button>
            )}
        </motion.section>
    )
}
