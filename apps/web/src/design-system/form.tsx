import { useId } from 'react';
import type {
  FormHTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from 'react';
import { cn } from './cn';
import { Icon } from './icons';

const CONTROL =
  'block w-full min-w-0 rounded-lg border border-input bg-background px-3 text-sm text-foreground ' +
  'shadow-xs transition-[border-color,box-shadow] duration-150 outline-none ' +
  'placeholder:text-subtle-foreground hover:border-foreground/25 ' +
  'focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/25 ' +
  'disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground ' +
  'aria-invalid:border-danger aria-invalid:ring-danger/15 ' +
  'file:mr-3 file:h-7 file:rounded-md file:border-0 file:bg-muted file:px-2.5 file:text-xs ' +
  'file:font-medium file:text-foreground';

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
    <div className="flex min-w-0 flex-col gap-2">
      <label htmlFor={id} className="text-foreground text-sm leading-none font-medium">
        {label}
      </label>
      {children({
        id,
        'aria-describedby': describedBy === '' ? undefined : describedBy,
        'aria-invalid': error === undefined ? undefined : true,
      })}
      {hint === undefined ? null : (
        <p id={hintId} className="text-muted-foreground text-xs leading-snug">
          {hint}
        </p>
      )}
      {error === undefined ? null : (
        <p
          id={errorId}
          role="alert"
          className="text-danger flex items-center gap-1.5 text-xs font-medium"
        >
          <Icon name="error" size="sm" />
          {error}
        </p>
      )}
    </div>
  );
}

export function Input(props: Unstyled<InputHTMLAttributes<HTMLInputElement>>): ReactNode {
  const isFile = props.type === 'file';
  return <input {...props} className={cn(CONTROL, isFile ? 'h-9 py-[3px]' : 'h-9')} />;
}

export function Textarea(props: Unstyled<TextareaHTMLAttributes<HTMLTextAreaElement>>): ReactNode {
  return <textarea rows={3} {...props} className={cn(CONTROL, 'min-h-20 py-2 leading-relaxed')} />;
}

/** A native select with the app's chevron; the element and its options are untouched. */
export function Select(props: Unstyled<SelectHTMLAttributes<HTMLSelectElement>>): ReactNode {
  const isMultiple = props.multiple === true;
  if (isMultiple) return <select {...props} className={cn(CONTROL, 'py-1.5')} />;
  return (
    <div className="relative min-w-0">
      <select {...props} className={cn(CONTROL, 'h-9 cursor-pointer appearance-none pr-9')} />
      <span className="text-muted-foreground pointer-events-none absolute inset-y-0 right-2.5 flex items-center">
        <Icon name="chevronDown" />
      </span>
    </div>
  );
}

export interface CheckboxProps extends Unstyled<
  Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>
> {
  readonly label: string;
  readonly description?: string;
}

export function Checkbox({ label, description, ...props }: CheckboxProps): ReactNode {
  return (
    <label className="group text-foreground flex cursor-pointer items-start gap-3 rounded-lg text-sm">
      <input
        {...props}
        type="checkbox"
        className={cn(
          'border-input mt-0.5 size-4 shrink-0 cursor-pointer rounded accent-[var(--color-primary)]',
          'focus-visible:ring-ring/45 outline-none focus-visible:ring-[3px]',
        )}
      />
      <span className="leading-snug">
        <span className="font-medium">{label}</span>
        {description === undefined ? null : (
          <span className="text-muted-foreground mt-0.5 block text-xs">{description}</span>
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
    <fieldset
      disabled={disabled}
      className="border-border bg-muted/30 flex flex-col gap-3 rounded-xl border p-4 disabled:opacity-60"
    >
      <legend className="text-foreground -ml-1 px-1 text-sm font-medium">{legend}</legend>
      {children}
    </fieldset>
  );
}

export type FormProps = Unstyled<FormHTMLAttributes<HTMLFormElement>>;

/** A vertical form layout. Native validation messages stay on. */
export function Form(props: FormProps): ReactNode {
  return <form {...props} className="flex w-full max-w-2xl flex-col gap-5" />;
}

/**
 * A compact toolbar of filters for list pages, in a row that wraps on narrow screens.
 * Submits as a plain GET, so the filters stay in the URL.
 */
export function FilterBar(props: FormProps): ReactNode {
  return (
    <form
      role="search"
      {...props}
      className={cn(
        'border-border bg-muted/40 flex flex-wrap items-end gap-x-3 gap-y-3 rounded-xl border p-3',
        '[&_label]:text-muted-foreground print:hidden [&_label]:text-xs [&_label]:font-medium [&>*]:min-w-0',
      )}
    />
  );
}

/** Pushes its children to the end of a FilterBar, such as Apply, Clear and Export. */
export function FilterActions({ children }: { readonly children: ReactNode }): ReactNode {
  return <div className="flex flex-wrap items-center gap-2 sm:ml-auto">{children}</div>;
}

/** A filter field that takes the spare width of a FilterBar, such as a search box. */
export function FilterGrow({ children }: { readonly children: ReactNode }): ReactNode {
  return <div className="min-w-48 flex-1 basis-56">{children}</div>;
}

export function FormActions({ children }: { readonly children: ReactNode }): ReactNode {
  return (
    <div className="border-border flex flex-wrap items-center gap-2 border-t pt-4">{children}</div>
  );
}
