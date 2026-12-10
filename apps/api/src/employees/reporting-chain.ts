/** Far deeper than any real organization; stops the walk if the data is already corrupt. */
export const MAX_REPORTING_DEPTH = 1000;

/**
 * True when making `managerId` the manager of `employeeId` would close a loop: walking up
 * from the new manager eventually reaches the employee. `getManagerOf` returns null at the top.
 */
export async function wouldCreateCycle(
  employeeId: string,
  managerId: string,
  getManagerOf: (id: string) => Promise<string | null>,
): Promise<boolean> {
  let current: string | null = managerId;
  for (let depth = 0; current !== null && depth < MAX_REPORTING_DEPTH; depth += 1) {
    if (current === employeeId) {
      return true;
    }
    current = await getManagerOf(current);
  }
  // A chain that never ends is itself a loop somewhere above; refuse rather than extend it.
  return current !== null;
}
