import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useNavigation } from "react-router";

/*
 * The account pages' few building blocks, in the storefront's compact style:
 * one narrow column, 44px fields, 14px labels, one primary action per form,
 * errors next to the field they concern and announced to assistive technology.
 */

export function AccountLayout({
  title,
  intro,
  children,
  wide = false,
}: {
  title: string;
  intro?: ReactNode;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <div className={`shell pt-8 pb-section md:pt-14 ${wide ? "" : "flex justify-center"}`}>
      <div className={wide ? "mx-auto max-w-[42rem]" : "w-full max-w-[24rem]"}>
        <h1 className="font-serif text-title text-espresso">{title}</h1>
        {intro === undefined ? null : <div className="mt-2 text-small text-muted">{intro}</div>}
        <div className="mt-6 md:mt-8">{children}</div>
      </div>
    </div>
  );
}

type Tone = "info" | "success" | "error";

const TONE: Record<Tone, string> = {
  info: "border-line bg-paper text-espresso",
  success: "border-sage bg-paper text-espresso",
  error: "border-alert bg-paper text-espresso",
};

/** A short message about the page or the last form sent. Errors interrupt; the rest wait. */
export function Notice({ tone = "info", children }: { tone?: Tone; children: ReactNode }) {
  return (
    <p
      role={tone === "error" ? "alert" : "status"}
      className={`mb-5 rounded-xs border-l-2 px-3.5 py-2.5 text-small ${TONE[tone]}`}
    >
      {children}
    </p>
  );
}

interface FieldProps {
  label: string;
  name: string;
  type?: "text" | "email" | "password";
  autoComplete: string;
  defaultValue?: string;
  error?: string | undefined;
  hint?: string;
  required?: boolean;
  maxLength?: number;
  autoFocus?: boolean;
}

export function Field({
  label,
  name,
  type = "text",
  autoComplete,
  defaultValue,
  error,
  hint,
  required = true,
  maxLength,
  autoFocus,
}: FieldProps) {
  const id = useId();
  const [revealed, setRevealed] = useState(false);
  const described = [
    hint === undefined ? null : `${id}-hint`,
    error === undefined ? null : `${id}-error`,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-small font-medium text-espresso">
        {label}
        {required ? null : <span className="font-regular text-muted"> (optional)</span>}
      </label>
      <div className="relative">
        <input
          id={id}
          name={name}
          type={type === "password" && revealed ? "text" : type}
          autoComplete={autoComplete}
          defaultValue={defaultValue}
          required={required}
          maxLength={maxLength}
          autoFocus={autoFocus}
          spellCheck={false}
          data-secret={type === "password" ? "" : undefined}
          autoCapitalize={type === "text" ? "words" : "none"}
          aria-invalid={error === undefined ? undefined : true}
          aria-describedby={described === "" ? undefined : described}
          className={`block h-11 w-full rounded-xs border bg-paper px-3 text-body text-espresso transition-colors focus:border-espresso focus:outline-none aria-invalid:border-alert ${
            type === "password" ? "pr-16" : ""
          } border-line`}
        />
        {type === "password" ? (
          <button
            type="button"
            onClick={() => {
              setRevealed((value) => !value);
            }}
            aria-pressed={revealed}
            aria-label={revealed ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
            className="absolute inset-y-0 right-0 inline-flex min-w-14 items-center justify-center px-3 text-label font-medium text-muted hover:text-espresso"
          >
            {revealed ? "Hide" : "Show"}
          </button>
        ) : null}
      </div>
      {hint === undefined ? null : (
        <p id={`${id}-hint`} className="text-label text-muted">
          {hint}
        </p>
      )}
      {error === undefined ? null : (
        <p id={`${id}-error`} className="text-label text-alert">
          {error}
        </p>
      )}
    </div>
  );
}

/** The one primary action of a form; shows that it is working while the request is in flight. */
export function SubmitButton({
  children,
  busy,
  variant = "solid",
  name,
  value,
}: {
  children: ReactNode;
  busy: string;
  variant?: "solid" | "outline";
  name?: string;
  value?: string;
}) {
  const navigation = useNavigation();
  const submitting =
    navigation.state === "submitting" &&
    (name === undefined || navigation.formData?.get(name) === value);
  return (
    <button
      type="submit"
      name={name}
      value={value}
      disabled={submitting}
      aria-busy={submitting}
      className={
        variant === "solid"
          ? "inline-flex h-12 w-full items-center justify-center rounded-xs bg-espresso px-6 text-small font-medium text-porcelain transition-colors hover:bg-oxblood disabled:opacity-70"
          : "inline-flex h-11 items-center justify-center rounded-xs border border-espresso px-5 text-small font-medium text-espresso transition-colors hover:bg-espresso hover:text-porcelain disabled:opacity-70"
      }
    >
      {submitting ? busy : children}
    </button>
  );
}

export const linkClass =
  "font-medium text-espresso underline underline-offset-4 hover:text-oxblood";

/**
 * After a failed attempt, password fields start empty again. Without
 * JavaScript the page reloads and they are empty anyway; with it, the form
 * stays mounted, so they are cleared here.
 */
export function useClearedPasswords(result: unknown) {
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (result === undefined) return;
    for (const input of form.current?.querySelectorAll<HTMLInputElement>("input[data-secret]") ??
      []) {
      input.value = "";
    }
  }, [result]);
  return form;
}
