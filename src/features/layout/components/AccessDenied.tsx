"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { motion, useReducedMotion } from "framer-motion"
import { Eye, Lock, X } from "lucide-react"
import { useViewAs } from "@nandobfer/perfix/react"
import { Button } from "@/components/ui/button"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { safeHomeHref } from "../utils/company-home"
import { useSwitchView } from "./switch-view-context"

interface AccessDeniedProps {
    /** Primeira tela permitida (ou `null` sem nenhuma). Nunca é usada se for a tela atual. */
    homeHref: string | null
}

/**
 * Aviso de permissão insuficiente NA PRÓPRIA TELA (#225): sem redirecionar, a navegação não tem
 * como entrar em loop. Quem pode simular (administrador real) troca o tipo de visualização ou sai
 * da simulação; os demais voltam para a primeira tela que acessam.
 */
export function AccessDenied({ homeHref }: AccessDeniedProps) {
    const onSwitchView = useSwitchView()
    const pathname = usePathname()
    const reduceMotion = useReducedMotion()
    const { realIsAdministrator } = usePermissions()
    const { isSimulating, stop } = useViewAs()
    const canSwitch = realIsAdministrator && Boolean(onSwitchView)

    return (
        <motion.div
            initial={{ opacity: 0, y: reduceMotion ? 0 : 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
            className="flex min-h-[50vh] items-center justify-center"
        >
            <div role="alert" className="flex max-w-md flex-col items-center gap-4 rounded-lg border border-border bg-card px-6 py-8 text-center">
                <div className="rounded-full bg-muted p-3">
                    <Lock className="h-6 w-6 text-muted-foreground" aria-hidden />
                </div>
                <div className="space-y-1">
                    <h1 className="text-sm font-semibold text-foreground">Acesso negado</h1>
                    <p className="text-xs text-muted-foreground">
                        {isSimulating
                            ? "O perfil que você está visualizando não tem permissão para acessar esta tela."
                            : "Seu perfil não tem permissão para acessar esta tela. Se você precisa dela, peça a um administrador."}
                    </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2">
                    {canSwitch ? (
                        <>
                            <Button type="button" size="sm" onClick={onSwitchView ?? undefined}>
                                <Eye className="h-4 w-4" aria-hidden />
                                Trocar tipo de visualização
                            </Button>
                            {isSimulating && (
                                <Button type="button" size="sm" variant="outline" onClick={stop}>
                                    <X className="h-4 w-4" aria-hidden />
                                    Sair da simulação
                                </Button>
                            )}
                        </>
                    ) : (
                        <Button asChild size="sm" variant="outline">
                            <Link href={safeHomeHref(homeHref, pathname)}>Retornar para a Home</Link>
                        </Button>
                    )}
                </div>
            </div>
        </motion.div>
    )
}
