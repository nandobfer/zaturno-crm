"use client"

import { MetaLogo } from "@/components/brand/MetaLogo"
import { Button, type ButtonProps } from "@/components/ui/button"
import { cn } from "@/lib/utils"

type MetaConnectButtonProps = Omit<ButtonProps, "variant" | "asChild">

/**
 * Botão do Cadastro incorporado no padrão `Button` do CRM (`sm` por padrão, como "Cadastrar manualmente"), no azul da
 * Meta com o símbolo da Meta antes do texto. Desabilitado, mantém o ponteiro para o `title` com o motivo aparecer.
 * Abre o `FB.login`.
 */
export function MetaConnectButton({ className, size = "sm", children = "Conectar com a Meta", ...props }: MetaConnectButtonProps) {
    return (
        <Button
            type="button"
            size={size}
            className={cn("bg-[#0064E0] text-white shadow-sm hover:bg-[#0058C4] disabled:pointer-events-auto disabled:cursor-not-allowed disabled:hover:bg-[#0064E0]", className)}
            {...props}
        >
            <MetaLogo />
            {children}
        </Button>
    )
}
