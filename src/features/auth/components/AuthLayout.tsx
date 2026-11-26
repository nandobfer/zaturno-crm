"use client"

import type { ReactNode } from "react"
import { motion } from "framer-motion"
import { ZaturnoLogoLink } from "@/components/brand/ZaturnoLogoLink"
import { PAGE_GUTTER_X } from "@/components/crm/page-gutter"
import { cn } from "@/lib/utils"
import { AuthHeroArt } from "./AuthHeroArt"
import { HeroBackdrop } from "./hero/HeroBackdrop"

/**
 * Moldura da entrada, do cadastro, do "Esqueci minha senha" e da tela de erro (ZC-3), no layout da referência:
 * computador com o logo e o conteúdo à esquerda e a arte (painel neon, rede de nós e globo) à direita; celular
 * e larguras intermediárias com o logo acima do conteúdo e sem a arte (ela some antes de apertar o formulário).
 * Sempre escura e sempre com a marca da plataforma (a tela não revela empresa nenhuma).
 */
export function AuthLayout({ children }: { children: ReactNode }) {
    return (
        <main data-theme="dark" data-brand="zaturno" style={{ colorScheme: "dark" }} className="relative flex min-h-screen w-full overflow-hidden bg-surface text-default safe-area">
            <HeroBackdrop />

            <div className={cn("relative z-10 flex w-full flex-col justify-center py-10 xl:w-[44%] xl:shrink-0", PAGE_GUTTER_X)} data-testid="auth-content-column">
                <div className="mx-auto w-full max-w-[30rem] xl:mx-0">
                    <div className="mb-12 xl:mb-[5.25rem]">
                        {/* Em colunas estreitas o logo encolhe mantendo a proporção (nunca passa de 46px de altura). */}
                        <ZaturnoLogoLink variant="crm" tone="negative" height={46} priority className="max-h-[46px] max-w-full !h-auto" linkClassName="inline-block max-w-full" />
                    </div>
                    <motion.div initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, delay: 0.15, ease: [0.22, 1, 0.36, 1] }}>
                        {children}
                    </motion.div>
                </div>
            </div>

            <div className="relative hidden flex-1 xl:block" data-testid="auth-art-column">
                <AuthHeroArt />
            </div>
        </main>
    )
}
