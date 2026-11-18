import { Link } from 'react-router'
import { SearchX } from 'lucide-react'
import { Button, Card, State } from '../../shared/ui'

export function NotFoundPage() {
  return (
    <Card>
      <State
        icon={<SearchX />}
        title="Page not found"
        description="The address may be mistyped, or the page has moved."
        action={
          <Button variant="primary" asChild>
            <Link to="/">Go to the dashboard</Link>
          </Button>
        }
      />
    </Card>
  )
}
