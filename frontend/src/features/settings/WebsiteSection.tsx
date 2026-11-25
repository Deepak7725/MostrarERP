import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Copy, KeyRound } from 'lucide-react'
import { Button, Card, CardBody, CardHeader, Dialog, Field, Input, Notice, Select, Skeleton, State, useToast } from '../../shared/ui'
import { SCREENS, usePermission } from '../auth/permissions'
import { saveProblem } from './saveProblem'
import { enquiryAddress, getWebsite, newEnquiryKey, personValue, saveWebsite, WEBSITE_KEY } from './websiteApi'
import styles from './Settings.module.css'

/**
 * Settings → Website, task 1.5 part (decided 25 Nov 2026): who gets website leads and the key for the website's Enquiry form.
 * Task 1.12 adds the address, contact details, sections and publishing to this page.
 */
export function WebsiteSection() {
  const canEdit = usePermission(SCREENS.settingsCompany, 'edit')
  const queryClient = useQueryClient()
  const toast = useToast()
  const { data, isError, refetch } = useQuery({ queryKey: WEBSITE_KEY, queryFn: ({ signal }) => getWebsite(signal) })
  // null = untouched: the picker shows the saved choice.
  const [picked, setPicked] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [making, setMaking] = useState(false)

  if (isError) {
    return (
      <Card>
        <CardBody>
          <State kind="error" title="Could not load the website settings" action={<Button onClick={() => void refetch()}>Try again</Button>} />
        </CardBody>
      </Card>
    )
  }
  if (!data) {
    return (
      <Card>
        <CardBody>
          <Skeleton height="12rem" />
        </CardBody>
      </Card>
    )
  }

  const saved = personValue(data.leadsUserId)
  const person = picked ?? saved

  const save = async () => {
    setProblem(null)
    setSaving(true)
    try {
      queryClient.setQueryData(WEBSITE_KEY, await saveWebsite({ leadsUserId: person ? Number(person) : null, version: data.version }))
      setPicked(null)
      toast({ tone: 'success', title: 'Website settings saved' })
    } catch (err) {
      const { fields, message } = saveProblem(err, 'setting')
      setProblem(fields.leadsUserId ?? message)
    } finally {
      setSaving(false)
    }
  }

  const makeKey = async () => {
    setMaking(true)
    try {
      queryClient.setQueryData(WEBSITE_KEY, await newEnquiryKey())
      setConfirming(false)
      toast({ tone: 'success', title: 'Enquiry key made', description: 'Give it to whoever updates the website.' })
    } catch {
      toast({ tone: 'error', title: 'Could not make a key. Try again.' })
    } finally {
      setMaking(false)
    }
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(data.enquiryKey ?? '')
      toast({ tone: 'success', title: 'Key copied' })
    } catch {
      toast({ tone: 'error', title: 'Could not copy. Select the key and copy it by hand.' })
    }
  }

  return (
    <div className={styles.stack}>
      <Card>
        <CardHeader title="Website enquiries" description="The Enquiry form on your website creates a lead here, with source Website and a follow-up today." />
        <CardBody>
          {problem && <Notice tone="bad">{problem}</Notice>}
          <fieldset disabled={!canEdit} className={styles.fieldset}>
            <div className={styles.grid}>
              <Field label="Website leads go to" hint="This person gets every website lead. If nobody is chosen, or they are switched off, the first active Owner gets it.">
                <Select value={person} onChange={(e) => setPicked(e.target.value)}>
                  <option value="">First active Owner</option>
                  {data.people.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </Select>
              </Field>
            </div>
          </fieldset>
          {canEdit && (
            <div className={styles.formActions}>
              <Button variant="primary" onClick={() => void save()} disabled={person === saved} loading={saving}>
                Save settings
              </Button>
            </div>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Enquiry key" description="The website sends this key with every enquiry, so only your website can add leads." />
        <CardBody>
          <div className={styles.grid}>
            <Field
              label="Key"
              hint={data.enquiryKey ? 'Give it to whoever updates the website. A new key stops the old one at once.' : 'No key yet: the website cannot send enquiries until you make one.'}
            >
              <Input readOnly value={data.enquiryKey ?? ''} placeholder="No key yet" className={styles.mono} onFocus={(e) => e.currentTarget.select()} />
            </Field>
            <Field label="Website form sends to" hint="Works once the ERP is on a server the internet can reach.">
              <Input readOnly value={enquiryAddress(window.location.origin)} className={styles.mono} onFocus={(e) => e.currentTarget.select()} />
            </Field>
          </div>
          <div className={styles.formActions}>
            {data.enquiryKey && (
              <Button icon={<Copy />} onClick={() => void copy()}>
                Copy key
              </Button>
            )}
            {canEdit && (
              <Button icon={<KeyRound />} onClick={() => (data.enquiryKey ? setConfirming(true) : void makeKey())} loading={making && !confirming}>
                {data.enquiryKey ? 'Make new key' : 'Make key'}
              </Button>
            )}
          </div>
        </CardBody>
      </Card>

      <Dialog
        open={confirming}
        onOpenChange={setConfirming}
        title="Make a new enquiry key?"
        description="The old key stops working at once. Website enquiries are refused until the website is given the new key."
        footer={
          <>
            <Button onClick={() => setConfirming(false)}>Cancel</Button>
            <Button variant="danger" onClick={() => void makeKey()} loading={making}>
              Make new key
            </Button>
          </>
        }
      />
    </div>
  )
}
