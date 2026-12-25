/** "PendingApproval" → "Pending approval", "QC" stays: what a status is called until its name from Settings is loaded. */
export const readableKey = (key: string): string => key.replace(/([a-z])([A-Z])/g, (_, end: string, start: string) => `${end} ${start.toLowerCase()}`)

/** A status as people read it: its name from Settings, or the key in words while the names load. */
export const statusName = (statuses: { key: string; name: string }[] | undefined, key: string): string =>
  statuses?.find((s) => s.key === key)?.name ?? readableKey(key)
