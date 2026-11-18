import { Card, CardBody, Skeleton } from '../../shared/ui'

/** Shown inside the shell while a page's code loads (design system: skeletons, no whole-page spinners). */
export function PageSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading page">
      <Skeleton width="220px" height="2.2rem" />
      <div style={{ height: 'var(--space-6)' }} />
      <Card>
        <CardBody>
          <Skeleton width="40%" />
          <div style={{ height: 'var(--space-3)' }} />
          <Skeleton />
          <div style={{ height: 'var(--space-3)' }} />
          <Skeleton width="70%" />
        </CardBody>
      </Card>
    </div>
  )
}
