/** "1 tray", "3 trays"; give `many` when it is not simply the word with an s. */
export const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-IN')} ${n === 1 ? one : many}`
