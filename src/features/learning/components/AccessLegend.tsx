"use client"

import Link from "next/link"
import { Icon } from "@/components/zaturno/icons/icon"

/** Legenda da grade: o que cada quadrado significa e a nota sobre o Administrador (a mesma escolha vive na tela Perfis). */
export function AccessLegend() {
    return (
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-body-small text-subtle">
            <div className="flex flex-wrap items-center gap-4">
                <span className="flex items-center gap-1.5">
                    <span aria-hidden="true" className="size-3.5 rounded-sm bg-brand-bold" />
                    vê o curso
                </span>
                <span className="flex items-center gap-1.5">
                    <span aria-hidden="true" className="flex size-3.5 items-center justify-center rounded-sm border border-dashed border-brand text-brand">
                        <Icon name="ban" size="sm" className="scale-50" />
                    </span>
                    bloqueado nesta empresa
                </span>
                <span className="flex items-center gap-1.5">
                    <span aria-hidden="true" className="size-3.5 rounded-sm border border-dashed border-bold" />
                    não vê
                </span>
            </div>
            <p className="flex flex-wrap items-center gap-x-1.5">
                <Icon name="lock" size="sm" />
                <span>
                    O Administrador sempre vê tudo · Mesma escolha em{" "}
                    <Link href="/administracao/perfis" className="text-link underline">
                        Perfis
                    </Link>
                    , grupo Aprender
                </span>
            </p>
        </div>
    )
}
