// Whether a form on screen holds unsaved changes (LeaveGuard keeps this up to date). Signing out and an ended session ask
// here first, so they never throw typed work away (task F.27).
let forms = 0
let letGo = false

/** Called by LeaveGuard while its form has unsaved changes; returns the clean-up. */
export function holdUnsavedWork(): () => void {
  forms++
  letGo = false
  return () => void forms--
}

export const hasUnsavedWork = () => forms > 0 && !letGo

/** The person chose to leave without saving: the page may go without asking again. */
export const letUnsavedWorkGo = () => void (letGo = true)
