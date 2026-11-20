import { cn } from "@/lib/zaturno/utils";

export type ListProps = {
  children: React.ReactNode;
  /** Nome da lista, para leitor de tela, quando não há um título visível logo acima. */
  label?: string;
  /** Borda em volta e divisórias entre os itens (padrão), ou só divisórias. */
  variant?: "boxed" | "plain";
  className?: string;
};

/** Lista de itens relacionados: pessoas, documentos, notificações. Para comparar muitos campos, use DataTable. */
export function List({ children, label, variant = "boxed", className }: ListProps) {
  return (
    <ul
      aria-label={label}
      className={cn(
        "flex flex-col divide-y divide-[var(--sp-border)]",
        variant === "boxed" && "overflow-hidden rounded-300 border border-default bg-surface-raised",
        className,
      )}
    >
      {children}
    </ul>
  );
}

export type ListItemProps = {
  title: React.ReactNode;
  description?: React.ReactNode;
  /** Antes do texto: ícone, Avatar. */
  start?: React.ReactNode;
  /** Depois do texto: data, valor, status (Lozenge). */
  meta?: React.ReactNode;
  /** Ações do item (IconButton, ActionMenu). */
  actions?: React.ReactNode;
  /** Com href, o título vira link e a linha toda realça ao passar o mouse. */
  href?: string;
  /** Componente de link do framework (ex.: Link do Next). */
  linkComponent?: React.ElementType;
  className?: string;
};

export function ListItem({ title, description, start, meta, actions, href, linkComponent: LinkComponent = "a", className }: ListItemProps) {
  return (
    <li className={cn("relative flex items-center gap-150 px-250 py-150", href && "hover:bg-neutral-subtle-hovered", className)}>
      {start && <span className="flex shrink-0 items-center">{start}</span>}
      <div className="flex min-w-0 flex-1 flex-col gap-025">
        {href ? (
          // O link cobre a linha toda (pseudo-elemento), mas só o título é o texto do link.
          <LinkComponent href={href} className="truncate text-body font-medium text-default after:absolute after:inset-0 after:content-[''] hover:underline">
            {title}
          </LinkComponent>
        ) : (
          <span className="truncate text-body font-medium text-default">{title}</span>
        )}
        {description && <span className="text-body-small text-subtle">{description}</span>}
      </div>
      {meta && <span className="shrink-0 text-body-small text-subtlest">{meta}</span>}
      {/* Ações acima do link da linha, para continuarem clicáveis. */}
      {actions && <span className="relative flex shrink-0 items-center gap-025">{actions}</span>}
    </li>
  );
}
