import { useQueryClient } from '@tanstack/react-query'
import { ApiError } from '../api/http'
import { Button, State } from '../ui'

/**
 * A record page that could not load. 403 and 404: the record is gone or not for this person. Anything else (no connection, server
 * busy) may pass, so it offers Try again, which asks again for everything on the page that failed.
 */
export function RecordError({ title, error }: { title: string; error: Error | null }) {
  const queryClient = useQueryClient()
  if (error instanceof ApiError && (error.status === 403 || error.status === 404)) {
    return <State kind="error" title={title} description="It may have been deleted, or you may not have access to it." />
  }
  return (
    <State
      kind="error"
      title={title}
      description="The server did not answer as it should. Check your internet connection, then try again."
      action={<Button onClick={() => void queryClient.refetchQueries({ type: 'active', predicate: (q) => q.state.status === 'error' })}>Try again</Button>}
    />
  )
}
