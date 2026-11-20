import { useId } from "react";
import { cn } from "@/lib/zaturno/utils";
import { SkeletonText } from "./skeleton";

export type CardProps = Omit<React.ComponentProps<"section">, "title"> & {
  /** Título do cartão. Com ele, o cartão vira uma região com nome (section + heading). */
  title?: string;
  /** Ícone antes do título (adaptação do CRM, ADR 0005: os cartões de hoje têm ícone no título). Decorativo. */
  icon?: React.ReactNode;
  /** Nível do título na página, para manter a ordem dos headings (h2 dentro da página, h3 dentro de uma seção). */
  headingLevel?: 2 | 3 | 4;
  description?: React.ReactNode;
  /** Ações no canto do cabeçalho (botão, menu de ações). */
  actions?: React.ReactNode;
  footer?: React.ReactNode;
  /** Conteúdo carregando: mostra linhas de esqueleto no lugar do corpo. */
  isLoading?: boolean;
  /** Espaço interno. */
  padding?: "md" | "lg";
};

/** Adaptação do CRM (ADR 0005, acabamento da #186): 24px de espaço interno no md, como os cartões de hoje. */
const paddings = { md: "p-300", lg: "p-400" };

/**
 * Superfície elevada que agrupa um conteúdo relacionado: um resumo, um gráfico, um formulário curto.
 * Adaptação do CRM (ADR 0005, acabamento da #186): cartão com borda e sombra leve.
 */
export function Card({
  title,
  icon,
  headingLevel = 2,
  description,
  actions,
  footer,
  isLoading,
  padding = "md",
  className,
  children,
  ...props
}: CardProps) {
  const titleId = useId();
  const Heading = `h${headingLevel}` as const;
  const hasHeader = title || description || actions;
  return (
    <section
      aria-labelledby={title ? titleId : undefined}
      aria-busy={isLoading || undefined}
      className={cn("flex flex-col gap-200 rounded-300 border border-default bg-surface-raised text-default shadow-sm", paddings[padding], className)}
      {...props}
    >
      {hasHeader && (
        <header className="flex items-start justify-between gap-200">
          <div className="flex min-w-0 flex-col gap-025">
            {title && (
              <Heading id={titleId} className="flex items-center gap-100 text-heading-small">
                {icon && (
                  <span aria-hidden="true" className="inline-flex shrink-0 text-icon-brand [&_svg]:size-icon-sm">
                    {icon}
                  </span>
                )}
                {title}
              </Heading>
            )}
            {description && <p className="text-body text-subtle">{description}</p>}
          </div>
          {actions && <div className="-my-050 flex shrink-0 items-center gap-050">{actions}</div>}
        </header>
      )}
      {isLoading ? <SkeletonText lines={3} /> : children}
      {isLoading && <span className="sr-only">Carregando</span>}
      {footer && <footer className="flex flex-wrap items-center justify-end gap-100 border-t border-default pt-200">{footer}</footer>}
    </section>
  );
}
