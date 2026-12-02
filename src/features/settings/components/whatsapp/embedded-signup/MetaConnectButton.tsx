"use client"

import type { ButtonHTMLAttributes } from "react"
import { cn } from "@/lib/utils"

/**
 * Botão do Cadastro incorporado no visual original do exemplo da Meta ("Login with Facebook": fundo #1877f2, texto
 * branco em negrito, Helvetica 16 px, 40 px de altura, cantos de 4 px), com o texto em pt-BR. Abre o `FB.login`.
 */
export function MetaConnectButton({ className, children = "Conectar com a Meta", ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
    return (
        <button
            type="button"
            className={cn(
                "inline-flex h-10 cursor-pointer items-center justify-center rounded-[4px] border-0 bg-[#1877f2] px-6 font-[Helvetica,Arial,sans-serif] text-base font-bold text-white transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60",
                className,
            )}
            {...props}
        >
            {children}
        </button>
    )
}
