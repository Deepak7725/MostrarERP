import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router'
import { Image, Percent, Plus } from 'lucide-react'
import {
  Badge, Button, Card, CardBody, Checkbox, ExportButton, PageHeader, Pagination, SearchInput, Select, Skeleton, State, Toolbar, filtersOn,
} from '../../shared/ui'
import { useListState } from '../../shared/hooks/useListState'
import { attachmentUrl } from '../../shared/records/recordsApi'
import { SCREENS, usePermission, useWho } from '../auth/permissions'
import { priceRange } from './productSchema'
import { exportProducts, getProductOptions, getProducts, PRODUCT_OPTIONS_KEY, PRODUCTS_KEY, type ProductListItem } from './productsApi'
import styles from './Catalogue.module.css'

const FILTERS = { categoryId: '', modelId: '', showInactive: false }

/**
 * Products (task 1.6, spec §4): a photo grid with search, category and model filters. Standard list kit: server search,
 * sort and paging, Export, last filters remembered on this device. Switched-off products are hidden unless asked for.
 */
export function ProductsPage() {
  const canCreate = usePermission(SCREENS.products, 'create')
  const who = useWho()
  const canEdit = usePermission(SCREENS.products, 'edit')
  const canExport = usePermission(SCREENS.products, 'export')
  const navigate = useNavigate()
  const list = useListState('catalogue.products', { filters: FILTERS, sort: 'name', pageSize: 25 })
  const query = { sort: list.sort, search: list.searchFor, categoryId: list.filters.categoryId, modelId: list.filters.modelId, showInactive: list.filters.showInactive }
  const params = { ...query, page: list.page, pageSize: list.pageSize }
  const { data, isPending, isLoadingError: isError, refetch } = useQuery({
    queryKey: [...PRODUCTS_KEY, 'list', params],
    queryFn: ({ signal }) => getProducts(params, signal),
    placeholderData: keepPreviousData,
  })
  const { data: options } = useQuery({ queryKey: PRODUCT_OPTIONS_KEY, queryFn: ({ signal }) => getProductOptions(signal) })

  const add = canCreate && (
    <Button variant="primary" icon={<Plus />} onClick={() => void navigate('/products/new')}>Add product</Button>
  )
  return (
    <>
      <PageHeader
        title="Products"
        description="Busts, trays, stands and boxes with their sizes, prices and photos."
        actions={
          <>
            {canEdit && <Button variant="secondary" icon={<Percent />} onClick={() => void navigate('/products/price-update')}>Update prices</Button>}
            {add}
          </>
        }
      />
      <Card>
        <CardBody>
          <Toolbar
            filtersOn={filtersOn(list.filters, FILTERS)}
            tools={
              <>
                {list.isFiltered && <Button variant="ghost" size="sm" onClick={list.clear}>Clear filters</Button>}
                {canExport && <ExportButton onExport={() => exportProducts(query)} />}
              </>
            }
          >
            <SearchInput label="Search products" placeholder="Name, code, category or model" value={list.search} onChange={list.setSearch} />
            <Select aria-label="Category" value={list.filters.categoryId} onChange={(e) => list.setFilters({ categoryId: e.target.value })}>
              <option value="">All categories</option>
              {options?.categories.filter((c) => c.isActive || String(c.id) === list.filters.categoryId).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
            {(options?.models.length ?? 0) > 0 && (
              <Select aria-label="Model" value={list.filters.modelId} onChange={(e) => list.setFilters({ modelId: e.target.value })}>
                <option value="">All models</option>
                {options?.models.filter((m) => m.isActive || String(m.id) === list.filters.modelId).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </Select>
            )}
            <Select aria-label="Sort by" value={list.sort} onChange={(e) => list.setSort(e.target.value)} className={styles.sortSelect}>
              <option value="name">Name A–Z</option>
              <option value="code">Code</option>
              <option value="-newest">Newest first</option>
            </Select>
            <Checkbox label="Show switched-off" checked={list.filters.showInactive} onChange={(e) => list.setFilters({ showInactive: e.target.checked })} />
          </Toolbar>
          {isError ? (
            <State kind="error" title="Could not load the products" action={<Button onClick={() => void refetch()}>Try again</Button>} />
          ) : isPending ? (
            <ul className={styles.grid} aria-label="Loading products">
              {Array.from({ length: 8 }, (_, i) => (
                <li key={i} className={styles.skeletonCard}>
                  <Skeleton height="8rem" />
                  <Skeleton width="70%" />
                  <Skeleton width="40%" />
                </li>
              ))}
            </ul>
          ) : data.items.length === 0 ? (
            list.isFiltered ? (
              <State title="No product matches" description="Change the search or filters." />
            ) : (
              <State title="No products yet" description={canCreate ? 'Add the first product, then its sizes and photos.' : `Products are added by ${who(SCREENS.products, 'create')}.`} action={add} />
            )
          ) : (
            <>
              <ul className={styles.grid} aria-label="Products">
                {data.items.map((p) => <ProductCard key={p.id} product={p} />)}
              </ul>
              <Pagination page={list.page} pageSize={list.pageSize} total={data.total} onPageChange={list.setPage} onPageSizeChange={list.setPageSize} />
            </>
          )}
        </CardBody>
      </Card>
    </>
  )
}

function ProductCard({ product: p }: { product: ProductListItem }) {
  return (
    <li className={`${styles.card} ${styles.cardLink}`}>
      <div className={styles.thumb}>
        {p.mainPhotoId ? <img src={attachmentUrl(p.mainPhotoId)} alt="" loading="lazy" /> : <Image size={32} aria-hidden="true" />}
      </div>
      <div className={styles.cardBody}>
        <Link className={styles.name} to={`/products/${p.id}`}>{p.name}</Link>
        <span className={styles.meta}>{[p.code, p.model].filter(Boolean).join(' · ')}</span>
        <span className={styles.price}>{priceRange(p.priceFrom, p.priceTo)}</span>
        <span className={styles.cardFoot}>
          <Badge variant="neutral">{p.category}</Badge>
          {!p.isActive ? <Badge variant="neutral">Switched off</Badge> : <span className={styles.meta}>{p.variantCount === 1 ? '1 size' : `${p.variantCount} sizes`}</span>}
        </span>
      </div>
    </li>
  )
}
