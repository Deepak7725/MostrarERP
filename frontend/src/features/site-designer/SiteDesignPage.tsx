import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useSession } from '../auth/useSession'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { Camera, Copy, CopyPlus, Eye, FileText, LibraryBig, Pencil, Printer, Trash2, UserRoundPen, Warehouse } from 'lucide-react'
import {
  Badge, Breadcrumbs, Button, Card, CardBody, CardHeader, DataTable, DetailLayout, Dialog, KeyValueList, MoreMenu, NextStep, Notice, RecordHeader, State, Tabs, TabsContent, TabsList,
  TabsTrigger, useToast, type Column, type KeyValue,
} from '../../shared/ui'
import { formatDate, formatDateTime } from '../../shared/lib/format'
import { RecordActivity, RecordAttachments } from '../../shared/records/RecordPanels'
import { getAttachments, recordKey, uploadAttachment } from '../../shared/records/recordsApi'
import { SCREENS, usePermission, useWho } from '../auth/permissions'
import { PageSkeleton } from '../coming-soon/PageSkeleton'
import { ConfirmDelete } from '../settings/ConfirmDelete'
import { saveProblem } from '../settings/saveProblem'
import { FloorPlan } from './plan/FloorPlan'
import { DesignViews } from './scene/DesignViews'
import { fromDesign, type Library } from './scene/look'
import { PropCount } from './props/PropCount'
import { PrintSheets } from './PrintSheets'
import { LengthUnitSelect } from '../../shared/length/LengthField'
import { formatSize, useLengthUnit } from '../../shared/length/lengthUnit'
import { RecordError } from '../../shared/records/RecordError'
import { mm } from './plan/plan'
import { planUnits } from './plan/units'
import { designButtons, designNext, hasLinesToQuote, type DesignAction } from './designActions'
import { draftKey, newKey, readDraft } from './designDraft'
import { useDesignQuotation } from './useDesignQuotation'
import { CounterFacts, CounterView } from './counter/CounterView'
import type { TakeSnapshot } from './scene/ShopScene'
import {
  copySiteDesign, deleteSiteDesign, designNo, getSiteDesign, getSiteDesignOptions, markSiteDesignShown, newSiteDesignRevision, SITE_DESIGN_OPTIONS_KEY, siteDesignKey, SITE_DESIGNS_KEY,
  STATUS_BADGE, statusName, type ShopUnit, type ShopWall,
} from './siteDesignsApi'
import styles from './SiteDesigns.module.css'

/** One shop design revision (/site-designs/:id): the views (with walk mode and snapshots), walls, units, files, revisions and Activity. */
export function SiteDesignPage() {
  const id = Number(useParams().id)
  const show = useLocation().hash === '#show' // Show to customer: the picture at once
  const picture = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const toast = useToast()
  const [saving, setBusy] = useState<DesignAction | 'snapshot' | null>(null)
  const { make, making } = useDesignQuotation()
  const busy = making ? 'makeQuotation' : saving
  const snapshotRef = useRef<TakeSnapshot | null>(null)
  const readyKeys = useRef<Record<string, string>>({})
  const [deleting, setDeleting] = useState(false)
  const [showing, setShowing] = useState(false)
  const [printing, setPrinting] = useState(false)
  const opener = useRef<HTMLButtonElement>(null) // More, or Print when it has a button of its own
  const canCreate = usePermission(SCREENS.siteDesigns, 'create')
  const canEditQuote = usePermission(SCREENS.quotations, 'edit')
  const canApprove = usePermission(SCREENS.quotations, 'approve')
  const canOrder = usePermission(SCREENS.orders, 'create')
  const who = useWho()
  const lengthUnit = useLengthUnit()
  const me = useSession()
  const { data: d, isLoadingError: isError, error } = useQuery({ queryKey: siteDesignKey(id), queryFn: ({ signal }) => getSiteDesign(id, signal) })
  const { data: options, isPending: loadingOptions } = useQuery({ queryKey: SITE_DESIGN_OPTIONS_KEY, queryFn: ({ signal }) => getSiteDesignOptions(signal) })

  const drawn = !!d && !loadingOptions
  useEffect(() => {
    if (!show || !drawn) return
    const timer = window.setTimeout(() => picture.current?.scrollIntoView?.({ block: 'start' }), 0) // after the page itself went to its top
    return () => window.clearTimeout(timer)
  }, [show, drawn])

  if (isError) return <RecordError title="Could not open this shop design" error={error} />
  if (!d || loadingOptions) return <PageSkeleton /> // the theme's backdrop counts for the next step

  const newest = d.revisions[d.revisions.length - 1]
  const revise = async () => {
    setBusy('revise')
    try {
      const saved = await newSiteDesignRevision(d.id, d.version)
      queryClient.setQueryData(siteDesignKey(saved.id), saved)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: SITE_DESIGNS_KEY }),
        queryClient.invalidateQueries({ queryKey: recordKey('shop-design', d.id) }),
      ])
      toast({ tone: 'success', title: `Rev ${saved.revision} made` })
      void navigate(`/site-designs/${saved.id}`)
    } catch (err) {
      toast({ tone: 'error', title: saveProblem(err, 'shop design').message })
    } finally {
      setBusy(null)
    }
  }

  const markShown = async () => {
    setBusy('markShown')
    try {
      const saved = await markSiteDesignShown(d.id, d.version)
      queryClient.setQueryData(siteDesignKey(saved.id), saved)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: SITE_DESIGNS_KEY }),
        queryClient.invalidateQueries({ queryKey: recordKey('shop-design', d.id) }),
      ])
      setShowing(false)
      toast({ tone: 'success', title: `${designNo(d)} marked as shown to the customer` })
    } catch (err) {
      toast({ tone: 'error', title: saveProblem(err, 'shop design').message })
    } finally {
      setBusy(null)
    }
  }

  // Task K.4: a copy of this counter for everyone. The same key again (its answer was lost, a second tap) answers with the copy already made.
  const addReady = async () => {
    setBusy('addReady')
    try {
      const saved = await copySiteDesign(d.id, { customerId: null, leadId: null, showroomId: null, floorName: d.floorName, isShared: true, clientKey: (readyKeys.current[`${d.id}/${d.version}`] ??= newKey()) })
      await queryClient.invalidateQueries({ queryKey: [...SITE_DESIGNS_KEY, 'list'] })
      toast({ tone: 'success', title: `${saved.floorName} is in the ready-made counters`, action: { label: 'Show them', onClick: () => void navigate('/site-designs/ready') } })
    } catch (err) {
      toast({ tone: 'error', title: saveProblem(err, 'counter').message })
    } finally {
      setBusy(null)
    }
  }

  const { state: nextState, main } = designNext(
    d,
    hasLinesToQuote([...d.walls.flatMap((w) => w.units), ...d.freeUnits], options?.themes.find((t) => t.id === d.themeId)?.backdropId ?? null),
    { editQuote: canEditQuote, approve: canApprove, order: canOrder, create: canCreate },
    {
      design: who(SCREENS.siteDesigns, 'edit'), quote: who(SCREENS.quotations, 'create'), editQuote: who(SCREENS.quotations, 'edit'),
      approve: who(SCREENS.quotations, 'approve'), order: who(SCREENS.orders, 'create'),
    },
  )
  const { header, more } = designButtons(d, main, canCreate)
  // The three that save wait for each other.
  const buttons: Record<DesignAction, { label: string; icon: ReactNode; disabled?: boolean; run: () => void }> = {
    edit: { label: d.isCounter ? 'Edit counter' : 'Edit design', icon: <Pencil />, run: () => void navigate(`/site-designs/${d.id}/edit`) },
    makeQuotation: { label: 'Make quotation', icon: <FileText />, disabled: busy !== null, run: () => void make(d) },
    openQuotation: { label: `Open quotation ${d.quotation?.number}`, icon: <FileText />, run: () => void navigate(`/quotations/${d.quotation?.id}`) },
    revise: { label: 'New revision', icon: <CopyPlus />, disabled: busy !== null, run: () => void revise() },
    markShown: { label: 'Mark shown to customer', icon: <Eye />, disabled: busy !== null, run: () => setShowing(true) },
    join: { label: d.isCounter ? 'Put in a shop' : 'Add counters', icon: <Warehouse />, run: () => void navigate(`/site-designs/join?${d.isCounter ? 'pieces' : 'shop'}=${d.id}`) },
    copy: { label: 'Copy as new', icon: <Copy />, run: () => void navigate(`/site-designs/${d.id}/copy`) },
    addReady: { label: 'Add to ready-made counters', icon: <LibraryBig />, disabled: busy !== null, run: () => void addReady() },
    changeParty: { label: 'Change customer', icon: <UserRoundPen />, run: () => void navigate(`/site-designs/${d.id}/customer`) },
    print: { label: 'Print', icon: <Printer />, run: () => setPrinting(true) },
    delete: { label: 'Delete', icon: <Trash2 />, run: () => setDeleting(true) },
  }

  // Snapshots go to this revision's files as "Snapshot 1", "Snapshot 2"… (task D.6); a big one is made smaller and becomes a JPG.
  const saveSnapshot = async (png: Blob) => {
    try {
      const files = await getAttachments('shop-design', d.id)
      const used = files.items.map((f) => Number(/^Snapshot (\d+)\.(?:png|jpg)$/.exec(f.fileName)?.[1] ?? 0))
      const name = `Snapshot ${Math.max(0, ...used) + 1}.png`
      const { fileName } = await uploadAttachment('shop-design', d.id, new File([png], name, { type: 'image/png' }))
      await queryClient.invalidateQueries({ queryKey: recordKey('shop-design', d.id) })
      toast({ tone: 'success', title: `${fileName} saved to Files` })
    } catch (err) {
      toast({ tone: 'error', title: saveProblem(err, 'snapshot').message })
    }
  }

  const rows: KeyValue[] = [
    d.isShared ? { label: 'Kept in', value: <Link className={styles.link} to="/site-designs/ready">Ready-made counters</Link> } : {
      label: d.customerId ? 'Customer' : 'Lead',
      value: <Link className={styles.link} to={d.customerId ? `/customers/${d.customerId}` : `/leads/${d.leadId}`}>{d.partyCode} · {d.partyName}</Link>,
    },
    ...(d.showroom ? [{ label: 'Showroom', value: d.showroom }] : []),
    ...(d.quotation
      ? [{ label: 'Quotation', value: <Link className={styles.link} to={`/quotations/${d.quotation.id}`}>{d.quotation.number} · v{d.quotation.versionNumber}</Link> }]
      : []),
    ...(d.isCounter ? [] : [
    { label: 'Theme', value: options?.themes.find((t) => t.id === d.themeId)?.name ?? 'None' },
    { label: 'Wall thickness', value: mm(d.wallThicknessMm) },
    {
      label: 'Floor pattern',
      value: [d.floorTileMm > 0 ? `${mm(d.floorTileMm)} checks` : null, d.floorBorderMm > 0 ? `${mm(d.floorBorderMm)} border` : null, d.floorInlayMm > 0 ? `${mm(d.floorInlayMm)} inlay` : null]
        .filter(Boolean).join(' · ') || 'Plain',
    },
    ]),
    { label: 'Made on', value: `${formatDate(d.createdAtUtc)}${d.createdBy ? ` by ${d.createdBy}` : ''}` },
    { label: 'Last saved', value: formatDateTime(d.updatedAtUtc) },
  ]
  const columns: Column<ShopWall>[] = [
    {
      id: 'name',
      header: 'Wall',
      primary: true,
      cell: (w) => (
        <span className={styles.person}>
          <strong>{w.name}</strong>
          {w.openings.map((o) => (
            <span key={o.id} className={styles.meta}>
              {o.name ? `${o.type}: ${o.name}` : o.type} · {mm(o.widthMm)} wide, {mm(o.fromLeftMm)} from left
            </span>
          ))}
        </span>
      ),
    },
    { id: 'length', header: 'Length', align: 'end', cell: (w) => <span className={styles.num}>{mm(w.lengthMm)}</span> },
    { id: 'height', header: 'Height', align: 'end', cell: (w) => <span className={styles.num}>{mm(w.heightMm)}</span> },
    { id: 'corner', header: 'Corner', align: 'end', cell: (w) => <span className={styles.num}>{w.cornerDegrees}°</span> },
  ]

  const library: Library = { colours: options?.colours ?? [], themes: options?.themes ?? [], backdrops: options?.backdrops ?? [], props: options?.props ?? [], baseTypes: options?.baseTypes ?? [], trayTypes: options?.trayTypes ?? [], counterLook: d.counterLook }
  const unitTypes = options?.unitTypes ?? []
  const { layout, shapes } = planUnits(d.walls, d.freeUnits, unitTypes)
  const counter = d.isCounter ? d.freeUnits[0] : undefined
  const counterGlass = unitTypes.find((t) => t.id === counter?.unitTypeId)?.glass ?? 'Front'
  const snap = async () => {
    setBusy('snapshot')
    try {
      const png = await snapshotRef.current?.()
      if (png) await saveSnapshot(png)
    } finally {
      setBusy(null)
    }
  }
  const unitRows = [
    ...d.walls.flatMap((w, i) => w.units.map((u, j) => ({ ...u, where: `${w.name} · ${mm(u.fromLeftMm)} from left`, warn: layout.wallWarnings[i]![j]! }))),
    ...d.freeUnits.map((u, j) => ({ ...u, where: `Free · ${u.xMm}, ${u.yMm} · ${u.rotationDegrees}°`, warn: layout.freeWarnings[j]! })),
  ]
  const typeLabel = (u: ShopUnit) => {
    const name = unitTypes.find((t) => t.id === u.unitTypeId)?.name
    return name && name !== u.name ? `${name} · ` : ''
  }
  const unitColumns: Column<ShopUnit & { where: string; warn: string[] }>[] = [
    {
      id: 'name',
      header: 'Unit',
      primary: true,
      cell: (u) => (
        <span className={styles.person}>
          <strong>{u.code ? `${u.code} · ` : ''}{u.name}</strong>
          <span className={styles.meta}>{typeLabel(u)}{u.where}</span>
          {u.warn.length > 0 && <span className={styles.rowError}>{u.warn.join(' ')}</span>}
        </span>
      ),
    },
    { id: 'size', header: 'W × D × H', phone: 'plain', align: 'end', cell: (u) => <span className={styles.num}>{formatSize([u.widthMm, u.depthMm, u.heightMm], lengthUnit)}</span> },
    { id: 'pillar', header: 'Pillar', align: 'end', cell: (u) => (u.pillarAfterMm ? <span className={styles.num}>{mm(u.pillarAfterMm)}</span> : '—') },
    { id: 'boards', header: 'Boards', align: 'end', cell: (u) => (u.boardCount ? <span className={styles.num}>{`${u.boardCount} × ${formatSize([u.boardLengthMm ?? 0, u.boardWidthMm ?? 0], lengthUnit)}`}</span> : '—') },
  ]

  return (
    <>
      <Breadcrumbs items={[{ label: 'Site designs', to: '/site-designs' }, ...(d.isShared ? [{ label: 'Ready-made counters', to: '/site-designs/ready' }] : []), { label: designNo(d) }]} />
      <RecordHeader
        title={d.isShared ? d.floorName : d.partyName}
        number={designNo(d)}
        badge={<Badge variant={STATUS_BADGE[d.status]}>{statusName(options, d.status)}</Badge>}
        facts={[d.isShared ? { label: 'Counter', value: 'Ready-made, for everyone' } : { label: d.isCounter ? 'Counter' : 'Floor', value: d.floorName }, { label: 'Salesperson', value: d.assignedTo ?? '—' }]}
        actions={
          <>
            {header.map((key) => (
              <Button key={key} ref={key === 'print' ? opener : undefined} variant="secondary" icon={buttons[key].icon} loading={busy === key} disabled={buttons[key].disabled} onClick={buttons[key].run}>
                {buttons[key].label}
              </Button>
            ))}
            <MoreMenu ref={opener} loading={busy !== null && busy !== 'snapshot' && more.includes(busy)} items={more.map((key) => ({ label: buttons[key].label, icon: buttons[key].icon, disabled: buttons[key].disabled, onSelect: buttons[key].run }))} />
          </>
        }
      />
      <NextStep
        state={nextState}
        action={main === 'openNewest'
          ? newest && newest.id !== d.id && <Button asChild><Link to={`/site-designs/${newest.id}`}>Open Rev {newest.revision}</Link></Button>
          : main && (
            <Button variant={nextState.kind === 'next' ? 'primary' : 'secondary'} icon={buttons[main].icon} loading={busy === main} disabled={buttons[main].disabled} onClick={buttons[main].run}>
              {buttons[main].label}
            </Button>
          )}
      />
      <div className={styles.stack}>
        <div className={styles.unitPick}><LengthUnitSelect /></div>
        {d.status === 'ShownToCustomer' && (
          <Notice tone="info">The customer has seen this revision, so it is locked.{d.canRevise && ' Use New revision to make changes.'}</Notice>
        )}
        {d.status === 'Quoted' && (
          <Notice tone="info">A quotation was made from this revision, so it is locked.{d.canRevise && ' Use New revision to make changes; the quotation then offers Update quotation.'}</Notice>
        )}
        {!d.canEdit && readDraft(draftKey(me.id, d.id, d)) && (
          <Notice tone="warn" title="You have unsaved changes on this device"
            action={<Button size="sm" onClick={() => void navigate(`/site-designs/${d.id}/edit`)}>Show them</Button>}>
            They were made before this revision was locked.
          </Notice>
        )}
        <DetailLayout
          main={
            <div className={styles.stack} ref={picture}>
              {!d.isShared && !d.quotation && <p className={styles.meta}>Show the customer this picture here, on your screen. Their own link goes with the quotation.</p>}
              {counter ? (
                <>
                  <CounterView unit={fromDesign(d).freeUnits[0]!} glass={counterGlass} library={library} snapshotRef={snapshotRef} />
                  {d.canRevise && <div><Button icon={<Camera />} loading={saving === 'snapshot'} onClick={() => void snap()}>Take snapshot</Button></div>}
                  <CounterFacts unit={counter} glass={counterGlass} library={library} />
                </>
              ) : (
                <>
                  <DesignViews
                    plan={<FloorPlan walls={d.walls} units={shapes} floor={d} />}
                    shop={fromDesign(d)}
                    library={library}
                    unitTypes={unitTypes}
                    eyeHeightMm={options?.eyeHeightMm ?? 1600}
                    onSnapshot={d.canRevise ? saveSnapshot : undefined}
                    presentTitle={`${d.partyName} · ${d.floorName}`}
                  />
                  <PropCount placements={[...d.walls.flatMap((w) => w.units), ...d.freeUnits].flatMap((u) => u.placements)} library={library} themeId={d.themeId}
                    bases={[...d.walls.flatMap((w) => w.units), ...d.freeUnits].flatMap((u) => u.bases ?? [])}
                    trays={[...d.walls.flatMap((w) => w.units), ...d.freeUnits].flatMap((u) => u.trays ?? [])} />
                  <Card>
                    <CardHeader title="Walls" />
                    <CardBody>
                      <DataTable caption="Walls" columns={columns} data={d.walls} getRowId={(w) => String(w.id)}
                        empty={<State title="No walls yet" description={d.canEdit ? 'Use Edit design to enter them in mm.' : undefined} />} />
                    </CardBody>
                  </Card>
                  <Card>
                    <CardHeader title={`Units (${unitRows.length})`} />
                    <CardBody>
                      <DataTable caption="Units" columns={unitColumns} data={unitRows} getRowId={(u) => String(u.id)}
                        empty={<State title="No units yet" description={d.canEdit ? 'Use Edit design, then the Units tab and Fill wall.' : undefined} />} />
                    </CardBody>
                  </Card>
                </>
              )}
              <Card>
                <CardBody>
                  <Tabs remember="site-design" defaultValue="photos">
                    <TabsList aria-label="Shop design">
                      <TabsTrigger value="photos">Files</TabsTrigger>
                      <TabsTrigger value="activity">Activity</TabsTrigger>
                    </TabsList>
                    <TabsContent value="photos">
                      <RecordAttachments type="shop-design" id={d.id} />
                    </TabsContent>
                    <TabsContent value="activity">
                      <RecordActivity type="shop-design" id={d.id} />
                    </TabsContent>
                  </Tabs>
                </CardBody>
              </Card>
            </div>
          }
          aside={
            <div className={styles.stack}>
              <Card>
                <CardHeader title="Summary" />
                <CardBody>
                  <KeyValueList rows={rows} />
                </CardBody>
              </Card>
              {d.revisions.length > 1 && (
                <Card>
                  <CardHeader title="Revisions" />
                  <CardBody>
                    <KeyValueList
                      rows={d.revisions.map((r) => ({
                        label: r.id === d.id ? `Rev ${r.revision} (this one)` : `Rev ${r.revision}`,
                        value: r.id === d.id
                          ? statusName(options, r.status)
                          : <Link className={styles.link} to={`/site-designs/${r.id}`}>{statusName(options, r.status)} · {formatDate(r.updatedAtUtc)}</Link>,
                      }))}
                    />
                  </CardBody>
                </Card>
              )}
              {d.notes && (
                <Card>
                  <CardHeader title="Notes" />
                  <CardBody>
                    <p className={styles.notes}>{d.notes}</p>
                  </CardBody>
                </Card>
              )}
            </div>
          }
        />
      </div>
      {printing && <PrintSheets id={d.id} isCounter={d.isCounter} onClose={() => setPrinting(false)} returnTo={opener} />}
      {showing && (
        <Dialog
          open
          returnTo={opener}
          onOpenChange={(open) => !open && setShowing(false)}
          title={`Mark ${designNo(d)} as shown to the customer?`}
          description="The revision is then locked. Any change after this needs a new revision."
          footer={
            <>
              <Button variant="ghost" onClick={() => setShowing(false)}>Cancel</Button>
              <Button variant="primary" loading={busy === 'markShown'} onClick={() => void markShown()}>Mark shown</Button>
            </>
          }
        />
      )}
      {deleting && (
        <ConfirmDelete
          title={d.isShared ? `Remove ${d.floorName}?` : `Delete ${designNo(d)}?`}
          description={d.isShared ? 'Nobody can copy it any more. Counters already copied from it stay.' : d.revisions.length > 1 ? 'The revision before it becomes the working revision again.' : 'The design is hidden; its number is not given again.'}
          action={d.isShared ? 'Remove' : 'Delete revision'}
          onClose={() => setDeleting(false)}
          onConfirm={async () => {
            await deleteSiteDesign(d.id)
            await queryClient.invalidateQueries({ queryKey: SITE_DESIGNS_KEY })
            toast({ tone: 'success', title: `${designNo(d)} deleted` })
            const previous = d.revisions.filter((r) => r.id !== d.id).at(-1)
            void navigate(previous ? `/site-designs/${previous.id}` : d.isShared ? '/site-designs/ready' : '/site-designs')
          }}
        />
      )}
    </>
  )
}
