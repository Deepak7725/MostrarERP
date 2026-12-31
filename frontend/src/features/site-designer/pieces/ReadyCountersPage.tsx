import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router'
import { Copy, Pencil, Store, Trash2, Warehouse } from 'lucide-react'
import { Breadcrumbs, Button, MoreMenu, PageHeader, State, useToast } from '../../../shared/ui'
import { SCREENS, usePermission } from '../../auth/permissions'
import { ConfirmDelete } from '../../settings/ConfirmDelete'
import { deleteSiteDesign, SITE_DESIGNS_KEY, type ShopDesignListItem } from '../siteDesignsApi'
import { PieceGrid } from './PieceGrid'
import { CounterSize } from './PiecePicture'
import styles from './Pieces.module.css'

/** Task K.4 (/site-designs/ready): counters kept for everyone; a tap copies one for a customer and leaves the first as it is. */
export function ReadyCountersPage() {
  const canCreate = usePermission(SCREENS.siteDesigns, 'create')
  const canEdit = usePermission(SCREENS.siteDesigns, 'edit')
  const canDelete = usePermission(SCREENS.siteDesigns, 'delete')
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const toast = useToast()
  const [removing, setRemoving] = useState<ShopDesignListItem | null>(null)
  const go = (to: string) => () => void navigate(to)
  return (
    <>
      <Breadcrumbs items={[{ label: 'Site designs', to: '/site-designs' }, { label: 'Ready-made counters' }]} />
      <PageHeader title="Ready-made counters" description={canCreate ? 'Tap Copy to use one for a customer. The ready-made one stays as it is.' : 'Counters kept for everyone.'}
        actions={canCreate && <Button icon={<Warehouse />} onClick={go('/site-designs/join')}>Put counters in a shop</Button>} />
      <PieceGrid kind="shared" label="Ready-made counters"
        empty={
          <State title="No ready-made counters yet" description={canCreate ? 'Open a counter you like, tap More, then Add to ready-made counters.' : undefined}
            action={canCreate && <span className={styles.buttons}><Button asChild><Link to="/site-designs">See the counters</Link></Button><Button variant="primary" icon={<Store />} onClick={go('/site-designs/counter/new')}>Design a counter</Button></span>} />
        }
        picture={(d, drawing) => <Link className={styles.open} to={`/site-designs/${d.id}`}>{drawing}<strong className={styles.name}>{d.floorName}</strong><CounterSize id={d.id} /></Link>}>
        {(d) => (canCreate || canEdit || canDelete) && (
          <div className={styles.cardActions}>
            {canEdit && <Button icon={<Pencil />} aria-label={`Edit ${d.floorName}`} onClick={go(`/site-designs/${d.id}/edit`)}>Edit</Button>}
            {canCreate && <Button variant="primary" icon={<Copy />} aria-label={`Copy ${d.floorName}`} onClick={go(`/site-designs/${d.id}/copy`)}>Copy</Button>}
            <MoreMenu row={d.floorName} items={[
              canCreate && { label: 'Put in a shop', icon: <Warehouse />, onSelect: go(`/site-designs/join?pieces=${d.id}`) },
              canDelete && { label: 'Remove', icon: <Trash2 />, onSelect: () => setRemoving(d) },
            ]} />
          </div>
        )}
      </PieceGrid>
      {removing && (
        <ConfirmDelete title={`Remove ${removing.floorName}?`} description="Nobody can copy it any more. Counters already copied from it stay." action="Remove"
          onClose={() => setRemoving(null)}
          onConfirm={async () => {
            await deleteSiteDesign(removing.id)
            await queryClient.invalidateQueries({ queryKey: [...SITE_DESIGNS_KEY, 'list'] })
            toast({ tone: 'success', title: `${removing.floorName} removed` })
          }} />
      )}
    </>
  )
}
