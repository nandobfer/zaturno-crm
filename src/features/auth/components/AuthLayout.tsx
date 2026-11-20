"use client"

import type { ReactNode } from "react"
import { motion } from "framer-motion"
import { ZaturnoLogo } from "@/components/brand/ZaturnoLogo"
import { AuthBrandPanel } from "./AuthBrandPanel"
import { LoginCarousel } from "./LoginCarousel"

/**
 * Tela de entrada com a cara da capa do manual Zaturno (#187). Computador: fotos dos segmentos em tela
 * cheia, marca à esquerda sob o véu azul e o painel de entrada à direita, por cima das fotos. Celular:
 * fundo claro, marca empilhada acima do formulário. Sempre a marca Zaturno e sempre o tema claro (o login
 * não revela empresa nenhuma); sem título próprio e sem versão.
 */
export function AuthLayout({ children }: { children: ReactNode }) {
    return (
        <main data-theme="light" data-brand="zaturno" className="relative flex min-h-screen w-full overflow-hidden bg-background">
            <div className="hidden lg:contents">
                <LoginCarousel />
            </div>
            <AuthBrandPanel />

            <div className="relative z-10 flex flex-1 flex-col items-center justify-center px-6 py-10 lg:ml-auto lg:w-[42%] lg:flex-none">
                <div className="mb-8 lg:hidden">
                    <ZaturnoLogo variant="crm" tone="positive" height={48} priority />
                </div>
                <motion.div
                    className="flex w-full max-w-sm justify-center"
                    initial={{ opacity: 0, y: 18 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.55, delay: 0.3, ease: [0.22, 1, 0.36, 1] }}
                >
                    {children}
                </motion.div>
            </div>
        </main>
    )
}
