import { cva } from "class-variance-authority";
import { Slot } from "radix-ui";
import type { LucideIcon } from "lucide-react";
import { AnyIcon, type IconSize } from "@/components/zaturno/icons/icon";
import type { IconName } from "@/components/zaturno/icons/registry";
import { cn } from "@/lib/zaturno/utils";
import { Spinner } from "./spinner";
import { Tooltip } from "./tooltip";

export type ButtonAppearance = "primary" | "default" | "subtle" | "danger" | "danger-subtle" | "link";
export type ButtonSize = "sm" | "md" | "lg";

/*
 * Estados:
 * - hover e pressionado só valem com o botão habilitado e fora do carregamento (not-disabled: e not-aria-disabled:);
 * - desabilitado usa o atributo disabled (sai da ordem de foco);
 * - carregando usa aria-disabled + aria-busy (continua focável, para o foco não se perder no meio da ação);
 * - foco visível: anel fino na cor de foco.
 *
 * Adaptações do CRM (ADR 0005, acabamento da #186): 36px no md, cantos de 6px (rounded-md), sombra leve,
 * anel de foco fino e desabilitado com 50% de opacidade, mantendo as cores da aparência.
 */
const buttonVariants = cva(
  [
    "relative inline-flex shrink-0 items-center justify-center font-medium whitespace-nowrap select-none",
    "transition-colors duration-fast ease-standard",
    "focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-focused",
    "disabled:pointer-events-none disabled:opacity-50",
    "aria-disabled:cursor-not-allowed",
  ],
  {
    variants: {
      appearance: {
        primary:
          "bg-brand-bold text-inverse shadow not-disabled:not-aria-disabled:hover:bg-brand-bold-hovered not-disabled:not-aria-disabled:active:bg-brand-bold-pressed",
        default:
          "border border-input bg-surface-raised text-default shadow-sm not-disabled:not-aria-disabled:hover:bg-neutral-subtle-hovered not-disabled:not-aria-disabled:active:bg-neutral-hovered",
        subtle:
          "bg-transparent text-subtle not-disabled:not-aria-disabled:hover:bg-neutral-subtle-hovered not-disabled:not-aria-disabled:hover:text-default not-disabled:not-aria-disabled:active:bg-neutral-hovered",
        danger:
          "bg-danger-bold text-inverse shadow-sm not-disabled:not-aria-disabled:hover:bg-danger-bold-hovered not-disabled:not-aria-disabled:active:bg-danger-bold-pressed",
        "danger-subtle":
          "bg-transparent text-danger not-disabled:not-aria-disabled:hover:bg-danger not-disabled:not-aria-disabled:active:bg-danger",
        link: "bg-transparent text-link underline-offset-2 not-disabled:not-aria-disabled:hover:underline not-disabled:not-aria-disabled:active:text-link-pressed",
      },
      size: {
        sm: "h-8 gap-050 rounded-md px-150 text-body-small",
        md: "h-9 gap-100 rounded-md px-200 text-body",
        lg: "h-10 gap-100 rounded-md px-300 text-body",
      },
      fullWidth: { true: "w-full" },
      iconOnly: { true: "px-0" },
      selected: { true: "" },
    },
    compoundVariants: [
      // Selecionado: só para as aparências neutras (alternância, filtro ativo).
      {
        appearance: ["default", "subtle"],
        selected: true,
        className:
          "border-brand bg-selected text-brand not-disabled:not-aria-disabled:hover:bg-selected not-disabled:not-aria-disabled:hover:text-brand not-disabled:not-aria-disabled:active:bg-selected",
      },
      // Botão só com ícone é quadrado.
      { iconOnly: true, size: "sm", className: "w-8" },
      { iconOnly: true, size: "md", className: "w-9" },
      { iconOnly: true, size: "lg", className: "w-10" },
    ],
    defaultVariants: { appearance: "default", size: "md" },
  },
);

/** Ícones seguem a escala: 16px nos botões sm e md, 20px no lg. */
const iconSize: Record<ButtonSize, IconSize> = { sm: "sm", md: "sm", lg: "md" };

type SharedProps = Omit<React.ComponentProps<"button">, "children"> & {
  appearance?: ButtonAppearance;
  size?: ButtonSize;
  /** Mostra um indicador e bloqueia novos cliques, sem trocar o rótulo nem a largura. */
  isLoading?: boolean;
  /** Texto para leitor de tela durante o carregamento. */
  loadingLabel?: string;
  /** Estado de alternância (aria-pressed). Só para as aparências default e subtle. */
  isSelected?: boolean;
};

export type ButtonProps = SharedProps & {
  children: React.ReactNode;
  /** Ícone do registro ou, enquanto faltar nele (#191, ADR 0005), um componente do lucide. */
  iconBefore?: IconName | LucideIcon;
  iconAfter?: IconName | LucideIcon;
  fullWidth?: boolean;
  /** Renderiza o filho (ex.: um link do Next) com a aparência de botão. Não combina com isLoading. */
  asChild?: boolean;
};

export type IconButtonProps = SharedProps & {
  /** Ícone do registro ou, enquanto faltar nele (#191, ADR 0005), um componente do lucide. */
  icon: IconName | LucideIcon;
  /** Nome acessível, obrigatório: vira o aria-label e a dica (Tooltip) ao passar o mouse ou focar. */
  label: string;
  /** Lado da dica. */
  tooltipSide?: "top" | "right" | "bottom" | "left";
};

/** Indicador centralizado sobre o conteúdo, que fica invisível mas ocupa o espaço (a largura não muda). */
function LoadingOverlay({ size, label }: { size: IconSize; label: string }) {
  return (
    <span className="absolute inset-0 flex items-center justify-center">
      <Spinner size={size} label={label} />
    </span>
  );
}

/** Bloqueia o clique durante o carregamento. Só é passado quando há onClick (Server Components não aceitam funções). */
function guardClick(isLoading: boolean | undefined, onClick: SharedProps["onClick"]) {
  if (!onClick) return undefined;
  return (event: React.MouseEvent<HTMLButtonElement>) => {
    if (isLoading) {
      event.preventDefault();
      return;
    }
    onClick(event);
  };
}

export function Button({
  appearance = "default",
  size = "md",
  iconBefore,
  iconAfter,
  isLoading = false,
  loadingLabel = "Carregando",
  isSelected,
  fullWidth,
  asChild = false,
  type = "button",
  className,
  children,
  onClick,
  ...props
}: ButtonProps) {
  const classes = cn(buttonVariants({ appearance, size, fullWidth, selected: isSelected }), className);
  const glyph = iconSize[size];

  if (asChild) {
    return (
      <Slot.Root className={classes} {...props}>
        {iconBefore && <AnyIcon icon={iconBefore} size={glyph} />}
        <Slot.Slottable>{children}</Slot.Slottable>
        {iconAfter && <AnyIcon icon={iconAfter} size={glyph} />}
      </Slot.Root>
    );
  }

  return (
    <button
      // Carregando: um submit não pode enviar o formulário de novo.
      type={isLoading && type === "submit" ? "button" : type}
      className={classes}
      aria-pressed={isSelected}
      aria-busy={isLoading || undefined}
      aria-disabled={isLoading || undefined}
      onClick={guardClick(isLoading, onClick)}
      {...props}
    >
      <span className={cn("inline-flex items-center gap-[inherit]", isLoading && "invisible")}>
        {iconBefore && <AnyIcon icon={iconBefore} size={glyph} />}
        {children}
        {iconAfter && <AnyIcon icon={iconAfter} size={glyph} />}
      </span>
      {isLoading && <LoadingOverlay size={glyph} label={loadingLabel} />}
    </button>
  );
}

/** Botão só com ícone. O label é obrigatório para que todo botão tenha nome acessível. */
export function IconButton({
  icon,
  label,
  appearance = "subtle",
  size = "md",
  isLoading = false,
  loadingLabel = "Carregando",
  isSelected,
  type = "button",
  tooltipSide,
  className,
  onClick,
  ...props
}: IconButtonProps) {
  const glyph = iconSize[size];
  return (
    <Tooltip content={label} side={tooltipSide}>
      <button
        type={isLoading && type === "submit" ? "button" : type}
        aria-label={label}
        aria-pressed={isSelected}
        aria-busy={isLoading || undefined}
        aria-disabled={isLoading || undefined}
        className={cn(buttonVariants({ appearance, size, iconOnly: true, selected: isSelected }), className)}
        onClick={guardClick(isLoading, onClick)}
        {...props}
      >
        <AnyIcon icon={icon} size={glyph} className={cn(isLoading && "invisible")} />
        {isLoading && <LoadingOverlay size={glyph} label={loadingLabel} />}
      </button>
    </Tooltip>
  );
}

export { buttonVariants };
