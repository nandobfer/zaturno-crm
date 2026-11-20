import { Children, type ReactNode } from "react"
import { Button } from "@/components/zaturno/button"
import { PageHeader } from "@/features/layout/components/PageHeader"

interface CadastroHeaderProps {
    title: string
    description: string
    actionLabel?: string
    onAction?: () => void
    actionIcon?: ReactNode
    /** Ações da tela, exibidas à direita na linha do título. */
    children?: ReactNode
}

/** Cabeçalho das listas (`PageHeader`, #188): título, descrição e as ações à direita. */
export const CadastroHeader = ({ title, description, actionLabel, onAction, actionIcon, children }: CadastroHeaderProps) => {
    const hasButton = Boolean(actionLabel && onAction)
    const hasActions = hasButton || Children.toArray(children).length > 0

    return (
        <PageHeader
            title={title}
            description={description}
            actions={
                hasActions && (
                    <>
                        {children}
                        {hasButton && (
                            <Button appearance="primary" onClick={onAction}>
                                {actionIcon && <span className="inline-flex [&_svg]:size-4">{actionIcon}</span>}
                                {actionLabel}
                            </Button>
                        )}
                    </>
                )
            }
        />
    )
}
