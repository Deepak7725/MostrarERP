import { useState, type ReactNode } from 'react'
import { useForm } from 'react-hook-form'
import { FileText, Pencil, Send } from 'lucide-react'
import {
  ActivityTimeline, AttachmentList, Badge, Breadcrumbs, Button, Card, CardBody, CardHeader, DetailLayout, Field, Input, KeyValueList,
  LeaveGuard, MoneyInput, PageHeader, SaveBar, Select, StatusSteps, Tabs, TabsContent, TabsList, TabsTrigger, Textarea, useToast,
  type ActivityItem, type AttachmentItem,
} from '../../shared/ui'
import { formatINR } from '../../shared/lib/format'
import styles from './UiKitPage.module.css'

// Task 1.1 page patterns shown with sample data (design §5.2 detail page, §5.3 long form). Real pages use the same
// pieces with RecordActivity / RecordAttachments (shared/records), which talk to the API.

const now = Date.now()
const ago = (hours: number) => new Date(now - hours * 3_600_000).toISOString()

const SAMPLE_ACTIVITY: ActivityItem[] = [
  { id: 4, kind: 'Call', text: 'Spoke to Mr Raju. He wants the necklace busts in Midnight velvet, not Ivory.', atUtc: ago(2), by: 'Priya R' },
  { id: 3, kind: 'FileAdded', text: 'Shop front measurements.pdf', atUtc: ago(26), by: 'Priya R' },
  { id: 2, kind: 'StatusChange', text: 'Draft → Sent', atUtc: ago(30), by: 'Priya R' },
  { id: 1, kind: 'Note', text: 'Visited the Thrissur showroom. Two wall cabinets and one counter.', atUtc: ago(50), by: 'Arun K' },
]

const SAMPLE_FILES: AttachmentItem[] = [
  { id: 2, fileName: 'Shop front measurements.pdf', contentType: 'application/pdf', sizeBytes: 842_000, uploadedAtUtc: ago(26), uploadedBy: 'Priya R', canDelete: true },
  { id: 1, fileName: 'Counter photo.jpg', contentType: 'image/jpeg', sizeBytes: 2_410_000, uploadedAtUtc: ago(49), uploadedBy: 'Arun K', canDelete: false },
]

export function PagePatternsDemo({ Section }: { Section: (p: { title: string; children: ReactNode }) => ReactNode }) {
  return (
    <>
      <Section title="Detail page">
        <DetailDemo />
      </Section>
      <Section title="Long form">
        <LongFormDemo />
      </Section>
    </>
  )
}

function DetailDemo() {
  const toast = useToast()
  const [activity, setActivity] = useState(SAMPLE_ACTIVITY)
  const [files, setFiles] = useState(SAMPLE_FILES)
  return (
    <div className={styles.demoFrame}>
      <Breadcrumbs items={[{ label: 'Sales', to: '/ui' }, { label: 'Quotations', to: '/ui' }, { label: 'QT/0012' }]} />
      <PageHeader
        title={
          <span className={styles.titleRow}>
            <span className={styles.docNo}>QT/0012</span>
            <Badge variant="accent">Sent</Badge>
          </span>
        }
        description="Lakshmi Jewellers, Thrissur"
        actions={
          <>
            <Button variant="secondary" icon={<Pencil />}>Edit</Button>
            <Button variant="secondary" icon={<FileText />}>PDF</Button>
            <Button variant="primary" icon={<Send />}>Send on WhatsApp</Button>
          </>
        }
      />
      <StatusSteps steps={['Quotation', 'Order', 'Production', 'Dispatch', 'Invoice', 'Paid']} current={0} />
      <DetailLayout
        main={
          <Card>
            <CardBody>
              <Tabs defaultValue="activity">
                <TabsList aria-label="Quotation">
                  <TabsTrigger value="lines">Lines</TabsTrigger>
                  <TabsTrigger value="activity">Activity</TabsTrigger>
                  <TabsTrigger value="files">Attachments ({files.length})</TabsTrigger>
                </TabsList>
                <TabsContent value="lines">
                  <p className={styles.muted}>The document's own content (lines, design…) goes in the first tabs.</p>
                </TabsContent>
                <TabsContent value="activity">
                  <ActivityTimeline
                    items={activity}
                    total={activity.length}
                    canAdd
                    onAdd={async (kind, text) => {
                      setActivity((a) => [{ id: a.length + 10, kind, text, atUtc: new Date().toISOString(), by: 'You' }, ...a])
                    }}
                  />
                </TabsContent>
                <TabsContent value="files">
                  <AttachmentList
                    items={files}
                    canUpload
                    maxSizeMb={10}
                    allowedTypes={['.jpg', '.jpeg', '.png', '.webp', '.pdf']}
                    hrefOf={() => '#ui-Detail page'}
                    onUpload={async (file) => {
                      setFiles((f) => [
                        { id: f.length + 10, fileName: file.name, contentType: file.type, sizeBytes: file.size, uploadedAtUtc: new Date().toISOString(), uploadedBy: 'You', canDelete: true },
                        ...f,
                      ])
                    }}
                    onDownload={async (f) => toast({ tone: 'info', title: `Sample only: ${f.fileName}` })}
                    onDelete={async (f) => setFiles((all) => all.filter((x) => x.id !== f.id))}
                  />
                </TabsContent>
              </Tabs>
            </CardBody>
          </Card>
        }
        aside={
          <Card>
            <CardHeader title="Summary" />
            <CardBody>
              <KeyValueList
                rows={[
                  { label: 'Customer', value: 'Lakshmi Jewellers' },
                  { label: 'Quotation no.', value: 'QT/0012', mono: true },
                  { label: 'Date', value: '17-Nov-2026' },
                  { label: 'Valid till', value: '02-Dec-2026' },
                  { label: 'Salesperson', value: 'Priya R' },
                  { label: 'Total', value: formatINR(184_500) },
                ]}
              />
            </CardBody>
          </Card>
        }
      />
    </div>
  )
}

interface DemoValues {
  name: string
  mobile: string
  city: string
  source: string
  budget: string
  notes: string
}

function LongFormDemo() {
  const toast = useToast()
  const form = useForm<DemoValues>({ defaultValues: { name: '', mobile: '', city: '', source: '', budget: '', notes: '' } })
  const dirty = form.formState.isDirty
  return (
    <form
      className={styles.demoFrame}
      noValidate
      onSubmit={form.handleSubmit(async (v) => {
        await new Promise((r) => setTimeout(r, 600))
        form.reset(v)
        toast({ tone: 'success', title: 'Saved (sample only)' })
      })}
    >
      <LeaveGuard when={dirty} />
      <div className={styles.formCards}>
        <Card>
          <CardHeader title="Customer" description="Sections are cards; two columns on desktop, one on phones." />
          <CardBody>
            <div className={styles.formGrid}>
              <Field label="Shop name" required>
                <Input {...form.register('name')} />
              </Field>
              <Field label="Mobile" required hint="10 digits">
                <Input inputMode="numeric" {...form.register('mobile')} />
              </Field>
              <Field label="City">
                <Input {...form.register('city')} />
              </Field>
              <Field label="Source">
                <Select {...form.register('source')}>
                  <option value="">Choose…</option>
                  <option>Walk-in</option>
                  <option>Instagram</option>
                  <option>Referral</option>
                </Select>
              </Field>
            </div>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Requirement" />
          <CardBody>
            <div className={styles.formGrid}>
              <Field label="Budget">
                <MoneyInput {...form.register('budget')} />
              </Field>
              <Field label="Notes" className={styles.full}>
                <Textarea rows={3} {...form.register('notes')} />
              </Field>
            </div>
          </CardBody>
        </Card>
      </div>
      <SaveBar dirty={dirty} saving={form.formState.isSubmitting} onCancel={() => form.reset()} />
    </form>
  )
}
