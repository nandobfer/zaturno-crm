"use client"

import { getColor } from "@/lib/constants/color-palette"
import { cn } from "@/lib/zaturno/utils"
import type { AccessOptionsDto } from "../types"

type Role = AccessOptionsDto["roles"][number]

/** Cabeçalho de coluna da grade: o perfil, com a cor dele. Clicar libera ou tira o perfil do curso (`aria-pressed`). */
export function AccessRoleHeader({ role, marked, onToggle }: { role: Role; marked: boolean; onToggle: (role: Role, marcado: boolean) => void }) {
    return (
        <button
            type="button"
            aria-pressed={marked}
            onClick={() => onToggle(role, !marked)}
            className={cn(
                "flex w-full min-w-24 flex-col items-center gap-1 rounded-md border px-2 py-2 text-body-small font-semibold transition-colors duration-fast ease-standard",
                "focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-focused",
                marked ? "border-brand bg-selected text-default" : "border-transparent text-subtle hover:bg-neutral-subtle-hovered hover:text-default",
            )}
        >
            <span aria-hidden="true" data-role-dot={marked ? "on" : "off"} className="size-2 shrink-0 rounded-full border" style={{ borderColor: getColor(role.cor).hex, backgroundColor: marked ? getColor(role.cor).hex : "transparent" }} />
            <span className="max-w-full truncate">{role.nome}</span>
            {!role.ativo && <span className="text-body-small font-normal text-subtlest">inativo</span>}
        </button>
    )
}
