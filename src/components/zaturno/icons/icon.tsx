import type { LucideIcon, LucideProps } from "lucide-react";
import { cn } from "@/lib/zaturno/utils";
import { iconRegistry, type IconName } from "./registry";

/** Tamanhos permitidos, ligados aos tokens icon.size.* (16, 20, 24, 32 px). */
const sizeClasses = {
  sm: "size-icon-sm",
  md: "size-icon-md",
  lg: "size-icon-lg",
  xl: "size-icon-xl",
} as const;

export type IconSize = keyof typeof sizeClasses;

export type IconProps = Omit<LucideProps, "size" | "ref"> & {
  name: IconName;
  size?: IconSize;
};

/**
 * Ícone do registro aprovado. Decorativo por padrão (aria-hidden); quando o ícone
 * aparece sozinho, dê o nome acessível ao elemento interativo, não ao ícone.
 * O tamanho vem só da prop size: uma classe size-* em className não substitui a da escala.
 */
export function Icon({ name, size = "md", className, ...props }: IconProps) {
  const Glyph = iconRegistry[name].component;
  return (
    <Glyph
      aria-hidden="true"
      strokeWidth={2}
      className={cn("shrink-0", sizeClasses[size], className)}
      {...props}
    />
  );
}

/**
 * Ícone do registro ou, enquanto o registro não tem o ícone (#191), um componente do lucide, no mesmo tamanho e traço.
 * Adaptação do CRM (ADR 0005), usada pelas props `icon` de `Tabs`, `Modal` e `ActionMenu`.
 */
export function AnyIcon({ icon, size = "md", className }: { icon: IconName | LucideIcon; size?: IconSize; className?: string }) {
  if (typeof icon === "string") return <Icon name={icon} size={size} className={className} />;
  const Glyph = icon;
  return <Glyph aria-hidden="true" strokeWidth={2} className={cn("shrink-0", sizeClasses[size], className)} />;
}
