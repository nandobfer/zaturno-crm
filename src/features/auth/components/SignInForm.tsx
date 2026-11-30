"use client";

import Link from "next/link";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/zaturno/button";
import { Checkbox } from "@/components/zaturno/checkbox";
import { TextField } from "@/components/zaturno/text-field";
import { cn } from "@/lib/utils";
import { authPageHref } from "@/lib/auth/callback-url";
import {
  SIGN_IN_EMPTY_MESSAGE,
  signInSchema,
  type SignInInput,
} from "../schemas";
import { useSignIn } from "../hooks/useSignIn";
import { useRememberedEmail } from "../hooks/useRememberedEmail";
import { AuthCard } from "./AuthCard";
import { AuthFormError } from "./AuthFormError";
import { AUTH_SUBTITLE, AuthHeading } from "./AuthHeading";
import { GoogleSignInButton } from "./GoogleSignInButton";
import { PasswordToggle } from "./PasswordToggle";
import { AUTH_FIELD, AUTH_SUBMIT, AUTH_SUBMIT_STYLE } from "./auth-styles";

export interface SignInFormProps {
  /** "Entrar com Google" aparece (integração Autenticação com Client ID e secret). */
  googleEnabled: boolean;
  /** Formulário de e-mail e senha (método ligado na integração Autenticação; padrão: ligado). */
  passwordEnabled?: boolean;
  /** "Esqueci minha senha" aparece (recuperação disponível na integração Autenticação, ZC-78; padrão: aparece). */
  passwordResetEnabled?: boolean;
  /** "Criar conta" aparece (há perfil padrão válido para novos usuários). */
  signupEnabled: boolean;
  callbackUrl: string | null;
  /** Erro vindo de `?error=` (ex.: Google recusado). */
  initialError: string | null;
}

/**
 * Entrada no layout da referência: "Acesse seu CRM", E-mail e Senha (com o olho), "Lembrar meu acesso",
 * "Esqueci minha senha" e "Entrar →"; "Entrar com Google" e "Criar conta" quando disponíveis. Erros nunca
 * revelam se o e-mail existe.
 */
export function SignInForm({
  googleEnabled,
  passwordEnabled = true,
  passwordResetEnabled = true,
  signupEnabled,
  callbackUrl,
  initialError,
}: SignInFormProps) {
  const form = useForm<SignInInput>({
    resolver: zodResolver(signInSchema),
    defaultValues: { email: "", senha: "" },
    reValidateMode: "onChange",
  });
  const { error, pending, withCredentials, withGoogle } = useSignIn(
    callbackUrl,
    initialError,
  );
  const remembered = useRememberedEmail((email) =>
    form.setValue("email", email),
  );
  const [showPassword, setShowPassword] = useState(false);
  const { errors } = form.formState;
  const emptyError =
    errors.email || errors.senha ? SIGN_IN_EMPTY_MESSAGE : null;

  const submit = form.handleSubmit(async (values) => {
    await withCredentials(values, () => remembered.persist(values.email));
  });

  return (
    <AuthCard testId="sign-in-form">
      <AuthHeading
        title={
          <>
            Acesse seu <span className="text-brand">CRM</span>
          </>
        }
        subtitle={AUTH_SUBTITLE}
      />
      <form
        onSubmit={submit}
        className="flex flex-col gap-4"
        noValidate
        aria-label="Entrar"
      >
        {passwordEnabled ? (
          <>
            <TextField
              id="sign-in-email"
              label="E-mail"
              isLabelHidden
              iconBefore="user"
              size="lg"
              type="email"
              autoComplete="email"
              placeholder="E-mail"
              className={AUTH_FIELD}
              aria-invalid={Boolean(errors.email) || undefined}
              {...form.register("email")}
            />
            <TextField
              id="sign-in-senha"
              label="Senha"
              isLabelHidden
              iconBefore="lock"
              size="lg"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              placeholder="Senha"
              className={AUTH_FIELD}
              aria-invalid={Boolean(errors.senha) || undefined}
              elemAfterInput={
                <PasswordToggle
                  visible={showPassword}
                  onToggle={() => setShowPassword((value) => !value)}
                  controls="sign-in-senha"
                />
              }
              {...form.register("senha")}
            />
            <div className="flex items-center justify-between gap-2 py-2.5 sm:gap-3">
              <Checkbox
                id="sign-in-lembrar"
                className="[&_label]:whitespace-nowrap [&_label]:text-[13px] sm:[&_label]:text-sm"
                label="Lembrar meu acesso"
                checked={remembered.remember}
                onCheckedChange={(value) =>
                  remembered.setRemember(value === true)
                }
              />
              {passwordResetEnabled && (
                <Link
                  href="/forgot-password"
                  className="shrink-0 whitespace-nowrap text-[13px] font-medium sm:text-sm text-brand hover:underline focus-visible:underline focus-visible:outline-none"
                >
                  Esqueci minha senha
                </Link>
              )}
            </div>
            <AuthFormError message={emptyError ?? error} />
            <Button
              type="submit"
              appearance="primary"
              fullWidth
              isLoading={pending === "credentials"}
              disabled={pending !== null}
              iconAfter={ArrowRight}
              className={cn("mt-2", AUTH_SUBMIT)}
              style={AUTH_SUBMIT_STYLE}
            >
              Entrar
            </Button>
          </>
        ) : (
          <AuthFormError message={error} />
        )}
        {googleEnabled && (
          <GoogleSignInButton
            onClick={() => void withGoogle()}
            isLoading={pending === "google"}
            disabled={pending !== null}
          />
        )}
        {/* "Criar conta" é o cadastro por e-mail e senha: some com o método desligado. */}
        {passwordEnabled && signupEnabled && (
          <p className="text-center text-sm text-subtle">
            Ainda não tem conta?{" "}
            <Link
              href={authPageHref("/sign-up", callbackUrl)}
              className="font-medium text-brand hover:underline"
            >
              Criar conta
            </Link>
          </p>
        )}
      </form>
    </AuthCard>
  );
}
