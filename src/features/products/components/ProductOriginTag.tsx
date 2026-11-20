import { FileSpreadsheet, PencilLine, Plug } from "lucide-react"
import { cn } from "@/lib/utils"
import type { ProductDto } from "../types"

const ORIGIN = {
    manual: { label: "Manual", icon: PencilLine, title: "Cadastrado pela tela" },
    planilha: { label: "Importado", icon: FileSpreadsheet, title: "Última importação por planilha" },
    api: { label: "API", icon: Plug, title: "Última carga pela API de entrada" },
} as const

/** Tag da origem do cadastro: Manual, Importado (planilha) ou API, com a data da última carga. */
export function ProductOriginTag({ origem, className }: { origem: ProductDto["origem"]; className?: string }) {
    const info = ORIGIN[origem.tipo]
    const Icon = info.icon
    const date = origem.em ? new Date(origem.em).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : null
    const imported = origem.tipo !== "manual"
    return (
        <span
            className={cn("inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium", imported ? "border-primary/30 bg-primary/5 text-primary" : "text-muted-foreground", className)}
            title={date ? `${info.title}: ${date}` : info.title}
        >
            <Icon className="h-2.5 w-2.5" aria-hidden />
            {info.label}
            {imported && date && <span className="font-normal">· {date}</span>}
        </span>
    )
}
