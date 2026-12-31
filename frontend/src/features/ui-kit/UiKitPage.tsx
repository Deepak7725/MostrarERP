import { useMemo, useState, type ReactNode } from 'react'
import { Download, IndianRupee, Pencil, Plus, Send, ShoppingCart, TriangleExclamationPoint, Users } from 'lucide-react'
import {
  activityKind,
  Badge,
  Button,
  ChoiceChips,
  PictureTiles,
  Slider,
  SwatchPicker,
  TYPED_KINDS,
  type TypedActivityKind,
  Card,
  CardBody,
  CardHeader,
  DataTable,
  DateRange,
  LineCell,
  LinesTable,
  Dialog,
  DialogClose,
  Drawer,
  Field,
  Input,
  MoneyInput,
  NextStep,
  Notice,
  NumberInput,
  PageHeader,
  Pagination,
  SearchInput,
  Select,
  Skeleton,
  StatCard,
  BarChart,
  State,
  TabLinks,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
  ThemeToggle,
  Toolbar,
  useToast,
  type BadgeVariant,
  type Column,
} from '../../shared/ui'
import { formatDate, formatINR, formatINRShort } from '../../shared/lib/format'
import { PagePatternsDemo } from './PagePatternsDemo'
import styles from './UiKitPage.module.css'

interface QuoteRow {
  no: string
  customer: string
  city: string
  date: string
  status: string
  badge: BadgeVariant
  total: number
}

const QUOTES: QuoteRow[] = [
  { no: 'QT/26-27/0118', customer: 'Lakshmi Jewellers', city: 'Thrissur', date: '2026-11-17', status: 'Sent', badge: 'accent', total: 121422 },
  { no: 'QT/26-27/0117', customer: 'Ruby Jewels', city: 'Coimbatore', date: '2026-11-15', status: 'Pending approval', badge: 'warn', total: 84300 },
  { no: 'QT/26-27/0116', customer: 'CMR Jewellery', city: 'Vizianagaram', date: '2026-11-12', status: 'Approved', badge: 'ok', total: 1245600 },
  { no: 'QT/26-27/0115', customer: 'Sri Ganesh Gold', city: 'Calicut', date: '2026-11-08', status: 'Expired', badge: 'bad', total: 46750 },
  { no: 'QT/26-27/0114', customer: 'Aadhya Diamonds', city: 'Chennai', date: '2026-11-05', status: 'Draft', badge: 'neutral', total: 15900 },
]

const SWATCHES = [
  ['--bg', 'Canvas'],
  ['--surface', 'Surface'],
  ['--sunken', 'Sunken'],
  ['--line', 'Line'],
  ['--ink', 'Ink'],
  ['--ink-2', 'Ink 2'],
  ['--accent', 'Accent'],
  ['--gold', 'Gold'],
  ['--gold-soft', 'Gold soft'],
  ['--nav', 'Navigation'],
  ['--nav-highlight', 'Nav highlight'],
  ['--ok', 'OK'],
  ['--warn', 'Warning'],
  ['--bad', 'Danger'],
] as const

const STATUS_MAP: Array<[BadgeVariant, string[]]> = [
  ['neutral', ['Draft', 'New', 'On hold']],
  ['accent', ['Sent', 'Confirmed', 'In production']],
  ['warn', ['Pending approval', 'Part paid', 'Low stock']],
  ['ok', ['Approved', 'Paid', 'Installed']],
  ['bad', ['Rejected', 'Overdue', 'Late']],
  ['gold', ['Featured', 'Converted', 'VIP customer']],
]

/** Picture tiles sample: the way in of "Make my shop" (task F.53). */
function PictureTilesDemo() {
  const [value, setValue] = useState('Left')
  const door = (x: number) => <svg viewBox="0 0 60 40"><path d={`M5 35V5H55V35H${x + 7}M${x - 7} 35H5`} fill="none" stroke="currentColor" strokeWidth="3" /></svg>
  return (
    <PictureTiles aria-label="Door" value={value} onChange={setValue}
      options={[{ value: 'Left', label: 'Left', picture: door(17) }, { value: 'Middle', label: 'Middle', picture: door(30) }, { value: 'Right', label: 'Right', picture: door(43) }]} />
  )
}

/** Slider sample: the width of a counter (task K.2). */
function SliderDemo() {
  const [value, setValue] = useState(1490)
  return <Slider aria-label="Counter width" min={600} max={3000} step={10} value={value} onChange={setValue} valueText={`${value / 10} cm`} />
}

/** Swatch picker sample: a floor finish in the shop design's Look card (task D.4). */
function SwatchDemo() {
  const [value, setValue] = useState<number | null>(null)
  const options = [
    { id: 1, name: 'Italian white marble', hex: '#ECE9E4' },
    { id: 2, name: 'Natural oak', hex: '#C49A6C' },
    { id: 3, name: 'Walnut', hex: '#5C3A21' },
    { id: 4, name: 'Black marble', hex: '#2B2B2B' },
  ]
  return <SwatchPicker aria-label="Floor finish" options={options} value={value} onChange={setValue} defaultSwatch={options[1]} />
}

/** Section wrapper with a display-font heading. */
/** Choice chips sample: the "How" row of the Follow-up done box (task 1.3). */
function ChipsDemo() {
  const [kind, setKind] = useState<TypedActivityKind>('Visit')
  const options = TYPED_KINDS.map((k) => ({ value: k, label: activityKind(k).label, icon: activityKind(k).icon }))
  return <ChoiceChips aria-label="How" options={options} value={kind} onChange={setKind} />
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={styles.section} aria-labelledby={`ui-${title}`}>
      <h2 id={`ui-${title}`} className={styles.sectionTitle}>
        {title}
      </h2>
      {children}
    </section>
  )
}

/**
 * /ui: every shared component and state, for checking the look in light and dark at every width.
 * Not in the menu. Locked to Super Admin once login exists.
 */
export function UiKitPage() {
  const toast = useToast()
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(25)
  const [dates, setDates] = useState({ from: '', to: '' })
  const [tableState, setTableState] = useState<'rows' | 'loading' | 'empty'>('rows')
  const [loadingButton, setLoadingButton] = useState(false)

  const columns = useMemo<Column<QuoteRow>[]>(
    () => [
      { id: 'no', header: 'Quotation', value: (r) => r.no, mono: true, primary: true, sortable: true },
      { id: 'customer', header: 'Customer', phone: 'plain', value: (r) => r.customer, sortable: true, cell: (r) => <a href="#ui-Table">{r.customer}</a> },
      { id: 'city', header: 'City', phone: 'plain', value: (r) => r.city },
      { id: 'date', header: 'Date', value: (r) => r.date, sortable: true, cell: (r) => formatDate(r.date) },
      { id: 'status', header: 'Status', value: (r) => r.status, cell: (r) => <Badge variant={r.badge}>{r.status}</Badge> },
      { id: 'total', header: 'Total', phone: 'amount', value: (r) => r.total, sortable: true, money: (r) => r.total },
    ],
    [],
  )

  const rows = tableState === 'empty' ? [] : QUOTES.filter((q) => q.customer.toLowerCase().includes(search.toLowerCase()))

  const fakeSave = () => {
    setLoadingButton(true)
    window.setTimeout(() => setLoadingButton(false), 1500)
  }

  return (
    <>
      <PageHeader
        title="UI kit"
        description="Every shared component and state. Check light and dark, and widths 375, 768, 1280 and 1440 px."
        actions={<ThemeToggle />}
      />

      <Section title="Colours">
        <div className={styles.swatches}>
          {SWATCHES.map(([token, name]) => (
            <div key={token} className={styles.swatch}>
              <span className={styles.chip} style={{ background: `var(${token})` }} />
              <span className={styles.swatchName}>{name}</span>
              <code className={styles.swatchToken}>{token}</code>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Typography">
        <Card>
          <CardBody className={styles.type}>
            <p className={styles.typeTitle}>Display: Marcellus for page titles</p>
            <p className={styles.typeBody}>Body: IBM Plex Sans for everything people read and type. Quotation QT/26-27/0118 was sent on {formatDate('2026-11-17')}.</p>
            <p className={styles.typeMono}>Mono: IBM Plex Mono for labels and codes · HSN 4421</p>
            <p className={styles.typeNumber}>{formatINR(121422)}</p>
          </CardBody>
        </Card>
      </Section>

      <Section title="Buttons">
        <Card>
          <CardBody className={styles.stack}>
            <div className={styles.row}>
              <Button variant="primary" icon={<Plus />}>
                Create quotation
              </Button>
              <Button icon={<Download />}>Export</Button>
              <Button variant="ghost">Cancel</Button>
              <Button variant="danger">Cancel invoice</Button>
            </div>
            <div className={styles.row}>
              <Button variant="primary" size="sm" icon={<Send />}>
                Send on WhatsApp
              </Button>
              <Button size="sm" icon={<Pencil />}>
                Edit
              </Button>
              <Button iconOnly icon={<Pencil />} aria-label="Edit quotation" />
              <Button variant="primary" loading={loadingButton} onClick={fakeSave}>
                Save quotation
              </Button>
              <Button disabled>Disabled</Button>
            </div>
          </CardBody>
        </Card>
      </Section>

      <Section title="Badges">
        <Card>
          <CardBody className={styles.stack}>
            {STATUS_MAP.map(([variant, labels]) => (
              <div key={variant} className={styles.row}>
                <code className={styles.variant}>{variant}</code>
                {labels.map((l) => (
                  <Badge key={l} variant={variant}>
                    {l}
                  </Badge>
                ))}
              </div>
            ))}
            <div className={styles.row}>
              <code className={styles.variant}>dot</code>
              <Badge variant="ok" dot>
                Visible
              </Badge>
              <Badge variant="warn" dot>
                Unpublished
              </Badge>
            </div>
          </CardBody>
        </Card>
      </Section>

      <Section title="Fields">
        <Card>
          <CardHeader title="Movement details" description="Two columns on desktop, one on phones." />
          <CardBody className={styles.formGrid}>
            <Field label="Customer name" required hint="As printed on invoices.">
              <Input placeholder="Lakshmi Jewellers" />
            </Field>
            <Field label="Mobile number" required error="Mobile number already belongs to Ruby Jewels. Open that lead?">
              <Input defaultValue="98470 12345" inputMode="tel" />
            </Field>
            <Field label="Lead source">
              <Select defaultValue="">
                <option value="" disabled>
                  Choose a source
                </option>
                <option>Instagram</option>
                <option>WhatsApp</option>
                <option>Website</option>
                <option>Referral</option>
              </Select>
            </Field>
            <Field label="Quantity" hint="Whole numbers only.">
              <NumberInput defaultValue="48" />
            </Field>
            <Field label="Advance received">
              <MoneyInput defaultValue="60,711.00" />
            </Field>
            <Field label="Branch">
              <Input value="Coimbatore" disabled readOnly />
            </Field>
            <Field label="Notes" className={styles.full}>
              <Textarea placeholder="Customer wants the gold mirror arch to match the ceiling trim." />
            </Field>
            <Field label="How (choice chips: one tap, 2–5 options)" className={styles.full}>
              <ChipsDemo />
            </Field>
            <Field label="Floor finish (swatch picker: palette colours, first = use the theme)" className={styles.full}>
              <SwatchDemo />
            </Field>
            <Field label="Width (slider: a size set by sliding)">
              <SliderDemo />
            </Field>
            <Field label="Door (picture tiles: pick by the picture, for people who read little)" className={styles.full}>
              <PictureTilesDemo />
            </Field>
          </CardBody>
        </Card>
      </Section>

      <Section title="Stat cards">
        <div className={styles.stats}>
          <StatCard icon={<Users />} label="Open leads" value="42" footnote="7 need a follow-up today" />
          <StatCard icon={<ShoppingCart />} label="Orders in production" value="11" tone="neutral" />
          <StatCard icon={<TriangleExclamationPoint />} label="Late jobs" value="3" tone="bad" />
          <StatCard icon={<IndianRupee />} label="Due this week" value={formatINR(260711, { whole: true })} tone="warn" />
        </div>
      </Section>

      <Section title="Bar chart">
        <Card>
          <CardBody>
            <BarChart label="Sales by month" format={formatINRShort} data={[{ label: 'Jun', value: 320000 }, { label: 'Jul', value: 410000 }, { label: 'Aug', value: 0 }, { label: 'Sep', value: 615000 }, { label: 'Oct', value: 280000 }, { label: 'Nov', value: 452000 }]} />
          </CardBody>
        </Card>
      </Section>

      <Section title="Table">
        <Card>
          <CardBody>
            <Toolbar
              filtersOn={dates.from || dates.to ? 1 : 0}
              tools={<Button size="sm" icon={<Download />}>Export</Button>}
              actions={<Button variant="primary" icon={<Plus />}>New quotation</Button>}
            >
              <SearchInput label="Search quotations" placeholder="Search customer" value={search} onChange={setSearch} />
              <Field label="Show" hideLabel>
                <Select value={tableState} onChange={(e) => setTableState(e.target.value as typeof tableState)}>
                  <option value="rows">Show rows</option>
                  <option value="loading">Show loading</option>
                  <option value="empty">Show empty</option>
                </Select>
              </Field>
              <DateRange label="Quotation date" from={dates.from} to={dates.to} onChange={setDates} />
            </Toolbar>
            <DataTable
              caption="Quotations"
              columns={columns}
              data={rows}
              getRowId={(r) => r.no}
              loading={tableState === 'loading'}
              empty={<State title="No quotations yet" description="Create your first quotation from a lead or a site design." />}
            />
            <Pagination page={page} pageSize={pageSize} total={214} onPageChange={setPage} onPageSizeChange={setPageSize} />
          </CardBody>
        </Card>
      </Section>

      <Section title="Lines table">
        <LinesTable caption="Order lines" columns={['Item', 'GST', { header: 'Qty', num: true }, { header: 'Amount', num: true }]}>
          <tr>
            <LineCell wide><Input aria-label="Item" defaultValue="Ring tray, navy velvet" /></LineCell>
            <LineCell label="GST"><Select aria-label="GST" defaultValue="18"><option value="18">18%</option><option value="5">5%</option></Select></LineCell>
            <LineCell num label="Qty">40</LineCell>
            <LineCell num label="Amount">{formatINR(18000)}</LineCell>
          </tr>
        </LinesTable>
      </Section>

      <Section title="Tab links">
        <TabLinks label="Tab links" links={[{ to: '/ui', label: 'This page' }, { to: '/system', label: 'Another page' }]} />
      </Section>

      <Section title="Tabs">
        <Card>
          <CardBody>
            <Tabs defaultValue="lines">
              <TabsList aria-label="Order sections">
                <TabsTrigger value="lines">Lines</TabsTrigger>
                <TabsTrigger value="design">Design</TabsTrigger>
                <TabsTrigger value="receipts">Receipts</TabsTrigger>
                <TabsTrigger value="activity">Activity</TabsTrigger>
              </TabsList>
              <TabsContent value="lines">4 lines · Taxable {formatINR(102900)}</TabsContent>
              <TabsContent value="design">Rev B approved on {formatDate('2026-11-18')}.</TabsContent>
              <TabsContent value="receipts">Advance {formatINR(60711)} received.</TabsContent>
              <TabsContent value="activity">No activity yet.</TabsContent>
            </Tabs>
          </CardBody>
        </Card>
      </Section>

      <Section title="Dialog, drawer and toast">
        <Card>
          <CardBody className={styles.row}>
            <Dialog
              trigger={<Button>Open dialog</Button>}
              title="Record payment"
              description="Against INV/26-27/0087, balance due ₹60,711.00."
              footer={
                <>
                  <DialogClose asChild>
                    <Button variant="ghost">Cancel</Button>
                  </DialogClose>
                  <DialogClose asChild>
                    <Button variant="primary">Record payment</Button>
                  </DialogClose>
                </>
              }
            >
              <div className={styles.stack}>
                <Field label="Amount" required>
                  <MoneyInput defaultValue="60,711.00" />
                </Field>
                <Field label="Payment mode">
                  <Select defaultValue="UPI">
                    <option>UPI</option>
                    <option>Bank transfer</option>
                    <option>Cheque</option>
                    <option>Cash</option>
                  </Select>
                </Field>
              </div>
            </Dialog>
            <Dialog
              trigger={<Button variant="danger">Cancel invoice…</Button>}
              title="Cancel invoice INV/26-27/0087?"
              description="The invoice stays in the records as Cancelled. This cannot be undone."
              footer={
                <>
                  <DialogClose asChild>
                    <Button variant="ghost">Keep invoice</Button>
                  </DialogClose>
                  <DialogClose asChild>
                    <Button variant="danger">Cancel invoice</Button>
                  </DialogClose>
                </>
              }
            />
            <Drawer trigger={<Button>Open drawer</Button>} title="Lead quick view">
              <div className={styles.stack}>
                <p>
                  <strong>Lakshmi Jewellers</strong>, Thrissur
                </p>
                <Badge variant="accent">Contacted</Badge>
                <p className={styles.muted}>Next follow-up {formatDate('2026-11-20')}.</p>
              </div>
            </Drawer>
            <Button onClick={() => toast({ tone: 'success', title: 'Quotation sent', description: 'QT/26-27/0118 sent on WhatsApp.' })}>Success toast</Button>
            <Button onClick={() => toast({ tone: 'error', title: 'Could not send', description: 'Check the internet connection and try again.' })}>
              Error toast
            </Button>
          </CardBody>
        </Card>
      </Section>

      <Section title="States">
        <div className={styles.states}>
          <Card>
            <State title="No leads yet" description="Add your first enquiry." action={<Button variant="primary" icon={<Plus />}>Add lead</Button>} />
          </Card>
          <Card>
            <State kind="error" title="Could not load quotations" description="The server did not answer." action={<Button>Try again</Button>} />
          </Card>
          <Card>
            <CardBody className={styles.stack}>
              <Skeleton width="40%" height="1.4em" />
              <Skeleton />
              <Skeleton width="85%" />
              <Skeleton width="60%" />
            </CardBody>
          </Card>
        </div>
      </Section>

      <Section title="Notices">
        <div className={styles.stack}>
          <Notice tone="info" title="Unpublished website changes">
            3 products changed since the last publish.
          </Notice>
          <Notice tone="warn" title="Advance not received" action={<Button size="sm">Record payment</Button>}>
            Production cannot start until 50% is received.
          </Notice>
          <Notice tone="bad" title="Invoice overdue">
            INV/26-27/0081 is 12 days past due.
          </Notice>
          <Notice tone="ok">Design Rev B approved by the customer.</Notice>
        </div>
      </Section>

      <Section title="Next step">
        <div className={styles.stack}>
          <NextStep state={{ kind: 'next', text: 'receive the advance of ₹50,000.00' }} action={<Button variant="primary">Receive payment</Button>} />
          <NextStep state={{ kind: 'waiting', who: 'Accounts', text: 'receive the advance of ₹50,000.00' }} />
          <NextStep state={{ kind: 'done', text: 'The order is sent, billed and paid.' }} action={<Button>Back to orders</Button>} />
          <NextStep state={{ kind: 'stopped', text: 'This order was cancelled.' }} action={<Button>Back to orders</Button>} />
        </div>
      </Section>

      <PagePatternsDemo Section={Section} />
    </>
  )
}
