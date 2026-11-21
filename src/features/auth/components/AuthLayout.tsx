"use client"

import type { ReactNode } from "react"
import { motion } from "framer-motion"
import { ZaturnoLogo } from "@/components/brand/ZaturnoLogo"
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
        <main data-theme="dark" data-brand="zaturno" style={{ colorScheme: "dark" }} className="relative flex min-h-screen w-full overflow-hidden bg-surface text-default">
            <HeroBackdrop />

            <div className="relative z-10 flex w-full flex-col justify-center px-6 py-10 sm:px-12 xl:w-[44%] xl:shrink-0 xl:pl-[10vw] xl:pr-12" data-testid="auth-content-column">
                <div className="mx-auto w-full max-w-[30rem] xl:mx-0">
                    <div className="mb-12 xl:mb-[5.25rem]">
                        {/* Em colunas estreitas o logo encolhe mantendo a proporção (nunca passa de 46px de altura). */}
                        <ZaturnoLogo variant="crm" tone="negative" height={46} priority className="max-h-[46px] max-w-full !h-auto" />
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
