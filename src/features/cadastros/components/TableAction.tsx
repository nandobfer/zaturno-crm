"use client"

import { IconButton, type ButtonAppearance } from "@/components/zaturno/button"
import type { IconName } from "@/components/zaturno/icons/registry"
import { Tooltip } from "@/components/zaturno/tooltip"

type TableActionType = "edit" | "create" | "delete" | "visualize" | "test" | "debug" | "reset-password" | "resend-invite"

interface TableActionProps {
  type: TableActionType
  onClick: () => void
  disabled?: boolean
  disabledReason?: string
  /** Nome da ação quando o padrão do tipo não descreve (ex.: "Remover vínculo" em vez de "Excluir"). */
  label?: string
}

/**
 * Ações de linha de tabela (#191): `IconButton` do DS, com o nome na dica e as cores de sempre do CRM, por token
 * (acompanham o tema). Classes por extenso para o Tailwind encontrá-las.
 */
const ACTION_CONFIG: Record<TableActionType, { icon: IconName; title: string; appearance: ButtonAppearance; className?: string }> = {
  edit: { icon: "pencil", title: "Editar", appearance: "subtle", className: "text-success not-disabled:not-aria-disabled:hover:text-success not-disabled:not-aria-disabled:hover:bg-success" },
  create: { icon: "plus", title: "Criar", appearance: "subtle", className: "text-success not-disabled:not-aria-disabled:hover:text-success not-disabled:not-aria-disabled:hover:bg-success" },
  delete: { icon: "trash-2", title: "Excluir", appearance: "danger-subtle" },
  visualize: { icon: "eye", title: "Visualizar", appearance: "subtle", className: "text-information not-disabled:not-aria-disabled:hover:text-information not-disabled:not-aria-disabled:hover:bg-information" },
  test: { icon: "plug", title: "Testar conexão", appearance: "subtle", className: "text-accent-teal not-disabled:not-aria-disabled:hover:text-accent-teal not-disabled:not-aria-disabled:hover:bg-accent-teal-subtler" },
  debug: { icon: "bug", title: "Debug", appearance: "subtle", className: "text-warning not-disabled:not-aria-disabled:hover:text-warning not-disabled:not-aria-disabled:hover:bg-warning" },
  "reset-password": { icon: "rotate-ccw", title: "Resetar senha", appearance: "subtle", className: "text-warning not-disabled:not-aria-disabled:hover:text-warning not-disabled:not-aria-disabled:hover:bg-warning" },
  "resend-invite": { icon: "mail", title: "Reenviar convite", appearance: "subtle", className: "text-information not-disabled:not-aria-disabled:hover:text-information not-disabled:not-aria-disabled:hover:bg-information" },
}

export function TableAction({ type, onClick, disabled = false, disabledReason, label }: TableActionProps) {
  const { icon, title, appearance, className } = ACTION_CONFIG[type]
  const action = <IconButton icon={icon} label={label ?? title} appearance={appearance} className={className} onClick={onClick} disabled={disabled} />

  if (!disabled || !disabledReason) return action

  // Desabilitado não recebe foco nem mouse: a explicação fica num invólucro focável.
  return (
    <Tooltip content={disabledReason}>
      <span className="inline-flex" tabIndex={0} aria-label={disabledReason}>
        {action}
      </span>
    </Tooltip>
  )
}
