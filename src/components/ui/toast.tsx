"use client"

import { Toaster as Sonner } from "sonner"

type ToasterProps = React.ComponentProps<typeof Sonner>

/**
 * Avisos começam abaixo da barra superior da casca: `--app-toast-top` é gravada pelo `AppShell`
 * (`useToastTopOffset`). Sem a casca (login, 404), vale a distância padrão do sonner. Abaixo de
 * 768px o modo celular (largura toda) é estendido em `globals.css`.
 */
const Toaster = ({ ...props }: ToasterProps) => {
  return (
      <Sonner
          className="toaster group"
          offset={{ top: "var(--app-toast-top, 24px)", right: 16 }}
          mobileOffset={{ top: "var(--app-toast-top, 16px)", left: 12, right: 12 }}
          toastOptions={{
              classNames: {
                  toast: "group toast group-[.toaster]:bg-background group-[.toaster]:text-foreground group-[.toaster]:border-border group-[.toaster]:shadow-lg",
                  description: "group-[.toast]:text-muted-foreground",
                  actionButton: "group-[.toast]:bg-primary group-[.toast]:text-primary-foreground",
                  cancelButton: "group-[.toast]:bg-muted group-[.toast]:text-muted-foreground",
                  error: "group-[.toaster]:bg-destructive group-[.toaster]:text-destructive-foreground group-[.toaster]:border-destructive",
                  success: "group-[.toaster]:bg-emerald-600 group-[.toaster]:text-white group-[.toaster]:border-emerald-600",
                  warning: "group-[.toaster]:bg-yellow-600 group-[.toaster]:text-white group-[.toaster]:border-yellow-600",
                  info: "group-[.toaster]:bg-emerald-600 group-[.toaster]:text-white group-[.toaster]:border-emerald-600",
              },
          }}
          {...props}
      />
  )
}

export { Toaster }
