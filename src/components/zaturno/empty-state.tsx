import { Icon } from "@/components/zaturno/icons/icon";
import type { IconName } from "@/components/zaturno/icons/registry";
import { cn } from "@/lib/zaturno/utils";

export type EmptyStateProps = {
  /** O que não há: "Nenhum pedido nesta semana." */
  title: string;
  /** O motivo ou o próximo passo. */
  description?: React.ReactNode;
  /** No máximo uma ação, que resolve o vazio. */
  action?: React.ReactNode;
  /** Ícone que remete ao conteúdo. */
  icon?: IconName;
  /** danger para falhas ao carregar (com "Tentar de novo" em action). */
  appearance?: "neutral" | "danger";
  /** Nível do título, para seguir a ordem da página. Sem ele, o título é um parágrafo. */
  headingLevel?: 2 | 3 | 4;
  size?: "sm" | "md";
  className?: string;
};

/** Explica por que uma lista, tabela ou painel está vazio, e o que a pessoa pode fazer. */
export function EmptyState({
  title,
  description,
  action,
  icon,
  appearance = "neutral",
  headingLevel,
  size = "md",
  className,
}: EmptyStateProps) {
  const Title = headingLevel ? (`h${headingLevel}` as const) : "p";
  const danger = appearance === "danger";
  return (
    <div
      className={cn(
        "mx-auto flex max-w-[28rem] flex-col items-center gap-100 text-center",
        size === "md" ? "px-300 py-600" : "px-200 py-300",
        className,
      )}
    >
      <Icon
        name={icon ?? (danger ? "circle-alert" : "file-search")}
        size={size === "md" ? "lg" : "md"}
        className={danger ? "text-icon-danger" : "text-icon-subtle"}
      />
      <Title className={size === "md" ? "text-heading-small" : "text-heading-xsmall"}>{title}</Title>
      {description && <p className="text-body text-subtle">{description}</p>}
      {action && <div className="mt-100">{action}</div>}
    </div>
  );
}
