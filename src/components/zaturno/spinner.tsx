import { Icon, type IconSize } from "@/components/zaturno/icons/icon";
import { cn } from "@/lib/zaturno/utils";

export type SpinnerProps = {
  size?: IconSize;
  /** Texto para leitor de tela. Deixe vazio só quando o elemento em volta já anuncia o carregamento. */
  label?: string;
  className?: string;
};

/** Indicador de carregamento. Herda a cor do texto em volta; com movimento reduzido, gira mais devagar. */
export function Spinner({ size = "md", label = "Carregando", className }: SpinnerProps) {
  return (
    <span className={cn("inline-flex shrink-0", className)}>
      <Icon name="loader-circle" size={size} className="animate-spin motion-reduce:animate-[spin_1.5s_linear_infinite]" />
      {label && <span className="sr-only">{label}</span>}
    </span>
  );
}
