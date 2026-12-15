import type { Department, Location, Page } from '@/lib/api-types';
import { serverGet } from '@/lib/server-api';

/**
 * Filter choices. A caller who may not list departments or locations (for example IT Support)
 * gets no choices, and the filter is not offered; the API still applies the report scope.
 */
export async function filterChoices(): Promise<{
  readonly departments: readonly Department[];
  readonly locations: readonly Location[];
}> {
  const [departments, locations] = await Promise.all([
    serverGet<Page<Department>>('/departments?isActive=true&pageSize=100&sortBy=name'),
    serverGet<Page<Location>>('/locations?isActive=true&pageSize=100&sortBy=name'),
  ]);
  return {
    departments: departments.ok ? departments.data.items : [],
    locations: locations.ok ? locations.data.items : [],
  };
}
