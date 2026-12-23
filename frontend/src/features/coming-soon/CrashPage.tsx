import { useRouteError } from 'react-router'
import { Button, Card, State } from '../../shared/ui'

// Chrome/Edge, Firefox and Safari each word a page file that will not load differently.
const FILE_NOT_LOADED = /dynamically imported module|importing a module script failed|unable to preload css/i

/**
 * Shown instead of the router's technical error page. The usual cause is an app left open while a new version was uploaded:
 * the old page files are gone, and only a reload fetches the new ones.
 */
export function CrashPage() {
  const error = useRouteError()
  const notLoaded = error instanceof Error && FILE_NOT_LOADED.test(error.message)
  return (
    <Card>
      <State
        kind="error"
        title={notLoaded ? 'This page could not be loaded' : 'Something went wrong on this page'}
        description={
          notLoaded
            ? 'The app may have been updated, or the internet dropped. Reload to go on.'
            : 'What you saved is safe. Reload to try again. If it happens again, tell the support team what you were doing.'
        }
        action={
          <Button variant="primary" onClick={() => window.location.reload()}>
            Reload
          </Button>
        }
      />
    </Card>
  )
}
