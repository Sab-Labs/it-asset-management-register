import { useId } from 'react';
import type {
  FormHTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from 'react';
import { cn } from './cn';

const CONTROL =
  'block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 ' +
  'shadow-sm placeholder:text-slate-400 focus:border-blue-600 focus:outline-2 ' +
  'focus:outline-blue-600/30 disabled:bg-slate-100 aria-invalid:border-red-600';

type Unstyled<T> = Omit<T, 'className' | 'style'>;

export interface FieldProps {
  readonly label: string;
  readonly hint?: string;
  readonly error?: string | undefined;
  /** Receives the ids that tie the control to its label, hint and error. */
  readonly children: (control: FieldControlProps) => ReactNode;
}

export interface FieldControlProps {
  readonly id: string;
  readonly 'aria-describedby': string | undefined;
  readonly 'aria-invalid': true | undefined;
}

/** A labelled form control with an optional hint and an error announced to screen readers. */
export function Field({ label, hint, error, children }: FieldProps): ReactNode {
  const id = useId();
  const hintId = hint === undefined ? undefined : `${id}-hint`;
  const errorId = error === undefined ? undefined : `${id}-error`;
  const describedBy = [hintId, errorId].filter((value) => value !== undefined).join(' ');
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-slate-800">
        {label}
      </label>
      {children({
        id,
        'aria-describedby': describedBy === '' ? undefined : describedBy,
        'aria-invalid': error === undefined ? undefined : true,
      })}
      {hint === undefined ? null : (
        <p id={hintId} className="text-xs text-slate-500">
          {hint}
        </p>
      )}
      {error === undefined ? null : (
        <p id={errorId} role="alert" className="text-xs font-medium text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

export function Input(props: Unstyled<InputHTMLAttributes<HTMLInputElement>>): ReactNode {
  return <input {...props} className={CONTROL} />;
}

export function Textarea(props: Unstyled<TextareaHTMLAttributes<HTMLTextAreaElement>>): ReactNode {
  return <textarea rows={3} {...props} className={CONTROL} />;
}

export function Select(props: Unstyled<SelectHTMLAttributes<HTMLSelectElement>>): ReactNode {
  return <select {...props} className={CONTROL} />;
}

export interface CheckboxProps extends Unstyled<
  Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>
> {
  readonly label: string;
  readonly description?: string;
}

export function Checkbox({ label, description, ...props }: CheckboxProps): ReactNode {
  return (
    <label className="flex items-start gap-2 text-sm text-slate-800">
      <input {...props} type="checkbox" className="mt-0.5 size-4 rounded border-slate-300" />
      <span>
        <span className="font-medium">{label}</span>
        {description === undefined ? null : (
          <span className="block text-xs text-slate-500">{description}</span>
        )}
      </span>
    </label>
  );
}

export interface FieldsetProps {
  readonly legend: string;
  readonly disabled?: boolean;
  readonly children: ReactNode;
}

/** A labelled group of related controls, such as a set of checkboxes. */
export function Fieldset({ legend, disabled = false, children }: FieldsetProps): ReactNode {
  return (
    <fieldset disabled={disabled} className="flex flex-col gap-2 disabled:opacity-60">
      <legend className="mb-1 text-sm font-medium text-slate-800">{legend}</legend>
      {children}
    </fieldset>
  );
}

export type FormProps = Unstyled<FormHTMLAttributes<HTMLFormElement>>;

/** A vertical form layout. Native validation messages stay on. */
export function Form(props: FormProps): ReactNode {
  return <form {...props} className="flex flex-col gap-4" />;
}

/** Filters laid out in a row that wraps, for list pages. Submits as a plain GET. */
export function FilterBar(props: FormProps): ReactNode {
  return (
    <form
      role="search"
      {...props}
      className={cn(
        'flex flex-wrap items-end gap-3 rounded-lg border border-slate-200 bg-white p-3 print:hidden',
      )}
    />
  );
}

export function FormActions({ children }: { readonly children: ReactNode }): ReactNode {
  return <div className="flex flex-wrap items-center gap-2 pt-2">{children}</div>;
}
