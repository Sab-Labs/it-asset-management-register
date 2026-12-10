import type { Department, Employee, Location, NamedReference, Page, User } from '@/lib/api-types';
import { serverGet } from '@/lib/server-api';
import type { SelectOption } from './form-spec';

// Choices come from the first 100 active records, the API's page limit. A searchable picker
// replaces these selects if an organization outgrows it.
const ACTIVE_CHOICES = '?isActive=true&pageSize=100';

async function loadItems<T>(path: string): Promise<readonly T[]> {
  const result = await serverGet<Page<T>>(path);
  return result.ok ? result.data.items : [];
}

/**
 * Makes sure the record's current link is offered even when it is no longer in the active list,
 * so opening and saving a form never clears a link silently.
 */
export function withCurrent(
  options: readonly SelectOption[],
  current: NamedReference | null | undefined,
): readonly SelectOption[] {
  if (
    current === null ||
    current === undefined ||
    options.some((option) => option.value === current.id)
  )
    return options;
  return [{ value: current.id, label: `${current.name} (inactive)` }, ...options];
}

export async function departmentOptions(): Promise<readonly SelectOption[]> {
  const items = await loadItems<Department>(`/departments${ACTIVE_CHOICES}&sortBy=name`);
  return items.map((item) => ({ value: item.id, label: `${item.name} (${item.code})` }));
}

export async function locationOptions(): Promise<readonly SelectOption[]> {
  const items = await loadItems<Location>(`/locations${ACTIVE_CHOICES}&sortBy=name`);
  return items.map((item) => ({ value: item.id, label: `${item.name} (${item.code})` }));
}

export async function employeeOptions(excludeId?: string): Promise<readonly SelectOption[]> {
  const items = await loadItems<Employee>(`/employees${ACTIVE_CHOICES}&sortBy=fullName`);
  return items
    .filter((item) => item.id !== excludeId)
    .map((item) => ({ value: item.id, label: `${item.fullName} (${item.employeeCode})` }));
}

export async function userOptions(): Promise<readonly SelectOption[]> {
  const items = await loadItems<User>(`/users${ACTIVE_CHOICES}&sortBy=email`);
  return items.map((item) => ({ value: item.id, label: item.email }));
}
