import type { ReactNode } from 'react';
import { Checkbox, Fieldset } from '@/design-system';
import type { Role } from '@/lib/api-types';

export interface RoleCheckboxesProps {
  readonly roles: readonly Role[];
  readonly selected: readonly string[];
  readonly onChange: (codes: readonly string[]) => void;
  readonly disabled?: boolean;
}

/** One checkbox per role. The API decides which grants the caller may make. */
export function RoleCheckboxes({
  roles,
  selected,
  onChange,
  disabled = false,
}: RoleCheckboxesProps): ReactNode {
  return (
    <Fieldset legend="Roles" disabled={disabled}>
      {roles.map((role) => (
        <Checkbox
          key={role.code}
          label={role.name}
          description={`${String(role.permissions.length)} permissions`}
          checked={selected.includes(role.code)}
          onChange={(event) =>
            onChange(
              event.currentTarget.checked
                ? [...selected, role.code]
                : selected.filter((code) => code !== role.code),
            )
          }
        />
      ))}
    </Fieldset>
  );
}
