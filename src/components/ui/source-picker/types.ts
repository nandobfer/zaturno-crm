import type { LucideIcon } from "lucide-react"

/** Uma origem: rótulo, ícone e, quando houver, os campos dela (`{ campo: rótulo }`). */
export interface SourceOption {
    label: string
    icon: LucideIcon
    /** Sem `fields`, a origem é escolhida direto (ex.: "Texto livre"). */
    fields?: Readonly<Record<string, string>>
}

/** Objeto de origens (`{ origem: SourceOption }`); a ordem das chaves é a ordem de exibição. */
export type SourceOptions = Readonly<Record<string, SourceOption>>

/** Escolha devolvida por `onPick`: a origem e, quando ela tem campos, o campo. */
export interface SourcePick {
    tipo: string
    campo?: string
}

/**
 * - `padrao`: botão com a origem atual que expande o painel abaixo dele;
 * - `reduzida`: botão "+" que abre uma busca (autocomplete) entre todas as opções;
 * - `completa`: botão "+" que expande o mesmo painel da `padrao`.
 */
export type SourcePickerVariant = "padrao" | "reduzida" | "completa"

/** Opção final da busca da variação reduzida ("Cliente · Cidade" ou "Texto livre"). */
export interface SourceEntry extends SourcePick {
    key: string
    label: string
    icon: LucideIcon
}
