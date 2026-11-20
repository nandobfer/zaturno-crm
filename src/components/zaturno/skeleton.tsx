import { cn } from "@/lib/zaturno/utils";

export type SkeletonProps = {
  /** Forma do bloco: linha de texto, retângulo (imagem, gráfico) ou círculo (avatar). */
  shape?: "text" | "rect" | "circle";
  /** Largura (CSS). Padrão: toda a largura. */
  width?: string;
  /** Altura (CSS), para rect e circle. */
  height?: string;
  className?: string;
};

/**
 * Bloco de esqueleto: mostra onde o conteúdo vai aparecer enquanto carrega, sem pular o layout.
 * É decorativo: quem carrega (a lista, o cartão) anuncia "Carregando" e usa aria-busy.
 */
export function Skeleton({ shape = "text", width, height, className }: SkeletonProps) {
  const circle = shape === "circle";
  // Adaptação do CRM (ADR 0005): círculo só com altura fica redondo (largura = altura), em vez de esticar na linha
  // toda — esticado, alargava a tabela e fazia aparecer a barra de rolagem enquanto carregava.
  const resolvedWidth = width ?? (circle ? height : undefined);
  return (
    <span
      aria-hidden="true"
      style={{ width: resolvedWidth, height: shape === "text" ? undefined : height, aspectRatio: circle && !height ? "1" : undefined }}
      className={cn(
        "block shrink-0 animate-pulse bg-neutral motion-reduce:animate-none",
        shape === "text" && "h-200 rounded-100",
        shape === "rect" && "rounded-md",
        circle && "rounded-circle",
        !resolvedWidth && "w-full",
        className,
      )}
    />
  );
}

/** Parágrafo de esqueleto: várias linhas, a última mais curta, como texto de verdade. */
export function SkeletonText({ lines = 3, className }: { lines?: number; className?: string }) {
  return (
    <span aria-hidden="true" className={cn("flex flex-col gap-100", className)}>
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} width={i === lines - 1 && lines > 1 ? "60%" : i % 2 ? "92%" : "100%"} />
      ))}
    </span>
  );
}
