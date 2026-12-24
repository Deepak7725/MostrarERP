import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import {
  Badge, Button, Card, CardBody, CardHeader, Checkbox, DataTable, Dialog, Field, Input, Notice, SearchInput, Select, State, Toolbar, useToast,
  type Column,
} from '../../shared/ui'
import { SCREENS, usePermission } from '../auth/permissions'
import { ConfirmDelete } from './ConfirmDelete'
import { saveProblem } from './saveProblem'
import { masterItemSchema, type MasterItemValues } from './schemas'
import {
  deleteMasterItem, getMasterItems, getMasterLists, LISTS_KEY, moveMasterItem, saveMasterItem, type MasterItem, type MasterList,
} from './taxListsApi'
import styles from './Settings.module.css'

/**
 * Settings → Lists (task 0.10, spec §2.7): pick a list, then add, edit, reorder (up/down arrows), switch off or delete
 * its items. Items in use can only be switched off. Lists are short, so they are shown whole (no paging).
 */
export function ListsSection() {
  const canCreate = usePermission(SCREENS.settingsMasters, 'create')
  const canEdit = usePermission(SCREENS.settingsMasters, 'edit')
  const canDelete = usePermission(SCREENS.settingsMasters, 'delete')
  const queryClient = useQueryClient()
  const toast = useToast()
  const [listKey, setListKey] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [includeInactive, setIncludeInactive] = useState(false)
  const [editing, setEditing] = useState<MasterItem | 'new' | null>(null)
  const [deleting, setDeleting] = useState<MasterItem | null>(null)
  const [moving, setMoving] = useState<number | null>(null)

  const lists = useQuery({ queryKey: LISTS_KEY, queryFn: ({ signal }) => getMasterLists(signal) })
  const list: MasterList | undefined = lists.data?.find((l) => l.key === listKey) ?? lists.data?.[0]
  const itemsKey = [...LISTS_KEY, list?.key, { search, includeInactive }]
  const items = useQuery({
    queryKey: itemsKey,
    queryFn: ({ signal }) => getMasterItems(list!.key, { search, includeInactive }, signal),
    enabled: !!list,
    placeholderData: keepPreviousData,
  })
  const rows = items.data ?? []
  // Arrows move an item past its visible neighbour; with a search, neighbours are hidden, so arrows are off.
  const canMove = canEdit && !search.trim()

  const move = async (item: MasterItem, direction: 'up' | 'down') => {
    if (!list) return
    setMoving(item.id)
    try {
      queryClient.setQueryData(itemsKey, await moveMasterItem(list.key, item.id, direction, includeInactive))
    } catch {
      toast({ tone: 'error', title: 'Could not move the item. Try again.' })
      await queryClient.invalidateQueries({ queryKey: LISTS_KEY })
    } finally {
      setMoving(null)
    }
  }

  const columns: Column<MasterItem>[] = [
    {
      id: 'name',
      header: 'Name',
      primary: true,
      cell: (i) =>
        canEdit ? (
          <button type="button" className={styles.linkButton} onClick={() => setEditing(i)}>{i.name}</button>
        ) : (
          i.name
        ),
    },
    { id: 'code', header: 'Code', mono: true, value: (i) => i.code ?? '' },
    { id: 'status', header: 'Status', cell: (i) => <Badge variant={i.isActive ? 'ok' : 'neutral'}>{i.isActive ? 'Active' : 'Off'}</Badge> },
    {
      id: 'actions',
      header: 'Actions',
      align: 'end',
      cell: (i) => {
        const at = rows.indexOf(i)
        return (
          <span className={styles.rowEnd}>
            {canMove && (
              <>
                <Button size="sm" variant="ghost" iconOnly icon={<ArrowUp />} aria-label={`Move ${i.name} up`} disabled={at === 0 || moving !== null} onClick={() => void move(i, 'up')} />
                <Button size="sm" variant="ghost" iconOnly icon={<ArrowDown />} aria-label={`Move ${i.name} down`} disabled={at === rows.length - 1 || moving !== null} onClick={() => void move(i, 'down')} />
              </>
            )}
            {canDelete && !i.inUse && (
              <Button size="sm" variant="ghost" iconOnly icon={<Trash2 />} aria-label={`Delete ${i.name}`} onClick={() => setDeleting(i)} />
            )}
          </span>
        )
      },
    },
  ]

  if (lists.isLoadingError)
    return (
      <Card>
        <State kind="error" title="Could not load the lists" action={<Button onClick={() => void lists.refetch()}>Try again</Button>} />
      </Card>
    )

  return (
    <Card>
      <CardHeader
        title="Lists"
        description="The choices shown in drop-downs across the app. Items in use can be switched off but not deleted."
        actions={
          canCreate && list && <Button size="sm" variant="primary" icon={<Plus />} onClick={() => setEditing('new')}>Add {list.itemName}</Button>
        }
      />
      <CardBody>
        {/* Outside the toolbar: it picks the list, so phones must not fold it away with the filters. */}
        <div className={styles.listPicker}>
          <Select
            aria-label="List"
            value={list?.key ?? ''}
            onChange={(ev) => {
              setListKey(ev.target.value)
              setSearch('')
            }}
          >
            {lists.data?.map((l) => (
              <option key={l.key} value={l.key}>{`${l.name} (${l.activeCount})`}</option>
            ))}
          </Select>
        </div>
        <Toolbar>
          <SearchInput label="Search items" placeholder="Name or code" value={search} onChange={setSearch} />
        </Toolbar>
        <div className={styles.toolbarBelow}>
          <Checkbox label="Show switched-off items" checked={includeInactive} onChange={(ev) => setIncludeInactive(ev.target.checked)} />
        </div>
        {items.isLoadingError ? (
          <State kind="error" title="Could not load the items" action={<Button onClick={() => void items.refetch()}>Try again</Button>} />
        ) : (
          <DataTable
            caption={list?.name ?? 'Items'}
            columns={columns}
            data={rows}
            getRowId={(i) => String(i.id)}
            loading={lists.isPending || items.isPending}
            empty={
              <State
                title={search ? 'No item matches' : 'Nothing in this list yet'}
                description={search || !list ? undefined : `Add the first ${list.itemName}.`}
              />
            }
          />
        )}
      </CardBody>
      {editing && list && <ItemDialog list={list} item={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      {deleting && list && (
        <ConfirmDelete
          title={`Delete ${deleting.name}?`}
          description="Only an item that is not used anywhere can be deleted."
          action="Delete item"
          onClose={() => setDeleting(null)}
          onConfirm={async () => {
            await deleteMasterItem(list.key, deleting.id)
            await queryClient.invalidateQueries({ queryKey: LISTS_KEY })
            toast({ tone: 'success', title: `${deleting.name} deleted` })
          }}
        />
      )}
    </Card>
  )
}

function ItemDialog({ list, item, onClose }: { list: MasterList; item: MasterItem | null; onClose: () => void }) {
  const queryClient = useQueryClient()
  const toast = useToast()
  const [problem, setProblem] = useState<string | null>(null)
  const form = useForm<MasterItemValues>({
    resolver: zodResolver(masterItemSchema),
    defaultValues: { name: item?.name ?? '', code: item?.code ?? '', isActive: item?.isActive ?? true },
  })
  const e = form.formState.errors

  const submit = form.handleSubmit(async (v) => {
    setProblem(null)
    try {
      await saveMasterItem(list.key, item?.id ?? null, {
        name: v.name.trim(),
        code: v.code.trim() ? v.code.trim().toUpperCase() : null,
        isActive: v.isActive,
        version: item?.version ?? null,
      })
      await queryClient.invalidateQueries({ queryKey: LISTS_KEY })
      toast({ tone: 'success', title: item ? 'Saved' : `Added to ${list.name.toLowerCase()}` })
      onClose()
    } catch (err) {
      const { fields, message } = saveProblem(err, list.itemName)
      for (const [key, text] of Object.entries(fields)) form.setError(key as keyof MasterItemValues, { message: text })
      setProblem(message)
    }
  })

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={item ? `Edit ${item.name}` : `Add ${list.itemName}`}
      description={item?.inUse ? 'This item is in use: it can be switched off but not deleted.' : undefined}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={form.formState.isSubmitting} onClick={() => void submit()}>Save</Button>
        </>
      }
    >
      <form onSubmit={submit} noValidate className={styles.stack}>
        {problem && <Notice tone="bad">{problem}</Notice>}
        <Field label="Name" required error={e.name?.message}>
          <Input autoFocus maxLength={100} {...form.register('name')} />
        </Field>
        <Field label="Code" hint="Optional short code, saved in capitals." error={e.code?.message}>
          <Input className="mono" autoCapitalize="characters" maxLength={20} spellCheck={false} {...form.register('code')} />
        </Field>
        <Checkbox label="Active" hint="Switched-off items stay on old records but can't be chosen for new ones." {...form.register('isActive')} />
      </form>
    </Dialog>
  )
}
