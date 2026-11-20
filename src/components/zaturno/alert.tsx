import { Icon } from "@/components/zaturno/icons/icon";
import type { IconName } from "@/components/zaturno/icons/registry";
import { cn } from "@/lib/zaturno/utils";
import { IconButton } from "./button";

export type FeedbackAppearance = "information" | "success" | "warning" | "danger" | "discovery";

/** Ícone e cores de cada papel. Compartilhado com o Toast. */
export const feedbackStyles: Record<FeedbackAppearance, { icon: IconName; iconClass: string; surface: string }> = {
  information: { icon: "info", iconClass: "text-icon-information", surface: "bg-information" },
  success: { icon: "circle-check", iconClass: "text-icon-success", surface: "bg-success" },
  warning: { icon: "triangle-alert", iconClass: "text-icon-warning", surface: "bg-warning" },
  danger: { icon: "circle-alert", iconClass: "text-icon-danger", surface: "bg-danger" },
  discovery: { icon: "megaphone", iconClass: "text-icon-discovery", surface: "bg-discovery" },
};

export type AlertProps = Omit<React.ComponentProps<"div">, "title"> & {
  appearance?: FeedbackAppearance;
  /** Frase curta que resume o aviso. */
  title?: string;
  /** Ações, normalmente botões com appearance="link". */
  actions?: React.ReactNode;
  /** Mostra o botão de fechar. Quem usa guarda o estado (o aviso some quando onDismiss esconde). */
  onDismiss?: () => void;
  /** Anuncia o aviso assim que aparece (role="alert"). Use para avisos que surgem depois de uma ação. */
  isAnnounced?: boolean;
};

/**
 * Aviso dentro da página: fica visível até a situação mudar. Para uma confirmação passageira, use o Toast.
 */
export function Alert({
  appearance = "information",
  title,
  actions,
  onDismiss,
  isAnnounced,
  className,
  children,
  ...props
}: AlertProps) {
  const style = feedbackStyles[appearance];
  return (
    <div
      role={isAnnounced ? "alert" : undefined}
      className={cn("flex items-start gap-150 rounded-300 p-200 text-default", style.surface, className)}
      {...props}
    >
      <Icon name={style.icon} size="md" className={style.iconClass} />
      <div className="flex min-w-0 flex-1 flex-col gap-050">
        {title && <p className="text-heading-xsmall">{title}</p>}
        {children && <div className="text-body">{children}</div>}
        {actions && <div className="mt-050 flex flex-wrap gap-200">{actions}</div>}
      </div>
      {onDismiss && <IconButton icon="x" label="Fechar aviso" size="sm" onClick={onDismiss} className="-mt-025 -mr-050" />}
    </div>
  );
}
