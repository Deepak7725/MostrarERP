import { useQuery } from '@tanstack/react-query'
import { useNavigate, useParams } from 'react-router'
import { Image, Pencil } from 'lucide-react'
import {
  Badge, Breadcrumbs, Button, Card, CardBody, CardHeader, DataTable, DetailLayout, KeyValueList, PageHeader, State,
  Tabs, TabsContent, TabsList, TabsTrigger, type Column, type KeyValue,
} from '../../shared/ui'
import { formatINR } from '../../shared/lib/format'
import { RecordActivity } from '../../shared/records/RecordPanels'
import { attachmentUrl } from '../../shared/records/recordsApi'
import { PageSkeleton } from '../coming-soon/PageSkeleton'
import { ProductPhotos } from './ProductPhotos'
import { priceRange, sizeText } from './productSchema'
import { LengthUnitSelect } from '../../shared/length/LengthField'
import { useLengthUnit } from '../../shared/length/lengthUnit'
import { getProduct, getProductOptions, PRODUCT_OPTIONS_KEY, productKey, type Variant } from './productsApi'
import styles from './Catalogue.module.css'

/**
 * One product (/products/:id, task 1.6): its sizes with prices (cost only for people with See cost), its photos and
 * Activity. The summary on the side shows what quotations will print.
 */
export function ProductPage() {
  const id = Number(useParams().id)
  const navigate = useNavigate()
  const { data: product, isLoadingError: isError } = useQuery({ queryKey: productKey(id), queryFn: ({ signal }) => getProduct(id, signal) })
  const { data: options } = useQuery({ queryKey: PRODUCT_OPTIONS_KEY, queryFn: ({ signal }) => getProductOptions(signal) })
  const lengthUnit = useLengthUnit()

  if (isError) return <State kind="error" title="Could not open this product" description="It may not exist, or you may not have access to it." />
  if (!product) return <PageSkeleton />

  const names = (ids: number[], list: { id: number; name: string }[] | undefined) =>
    ids.map((i) => list?.find((o) => o.id === i)?.name).filter(Boolean).join(', ') || '—'
  const showCost = product.variants.some((v) => v.costPrice !== undefined)
  const active = product.variants.filter((v) => v.isActive).map((v) => v.salePrice)
  const columns: Column<Variant>[] = [
    { id: 'label', header: 'Size', primary: true, cell: (v) => v.label },
    { id: 'size', header: 'L × W × H', value: (v) => sizeText(v, lengthUnit) || '—' },
    { id: 'sale', header: 'Sale price', align: 'end', cell: (v) => <span className={styles.nowrap}>{formatINR(v.salePrice)}</span> },
    ...(showCost
      ? [{ id: 'cost', header: 'Cost price', align: 'end' as const, cell: (v: Variant) => (v.costPrice == null ? '—' : <span className={styles.nowrap}>{formatINR(v.costPrice)}</span>) }]
      : []),
    { id: 'status', header: 'Status', cell: (v) => <Badge variant={v.isActive ? 'ok' : 'neutral'}>{v.isActive ? 'On' : 'Off'}</Badge> },
  ]
  const rows: KeyValue[] = [
    { label: 'Category', value: product.category },
    { label: 'Model', value: product.model ?? '—' },
    { label: 'Unit', value: product.unit },
    { label: 'HSN code', value: product.hsnCode, mono: true },
    { label: 'GST', value: product.gst },
    { label: 'Price', value: active.length > 0 ? priceRange(Math.min(...active), Math.max(...active)) : '—' },
    { label: 'Finishes', value: names(product.finishIds, options?.finishes) },
    { label: 'Colours', value: names(product.colourIds, options?.colours) },
  ]

  return (
    <>
      <Breadcrumbs items={[{ label: 'Products', to: '/products' }, { label: product.code }]} />
      <PageHeader
        sticky
        title={
          <span className={styles.titleRow}>
            <span className={styles.docNo}>{product.code}</span>
            <Badge variant={product.isActive ? 'ok' : 'neutral'}>{product.isActive ? 'Active' : 'Switched off'}</Badge>
          </span>
        }
        description={product.name}
        actions={product.canEdit && <Button variant="secondary" icon={<Pencil />} onClick={() => void navigate(`/products/${product.id}/edit`)}>Edit</Button>}
      />
      <DetailLayout
        main={
          <Card>
            <CardBody>
              <Tabs remember="product" defaultValue="sizes">
                <TabsList aria-label="Product">
                  <TabsTrigger value="sizes">Sizes ({product.variants.length})</TabsTrigger>
                  <TabsTrigger value="photos">Photos</TabsTrigger>
                  <TabsTrigger value="activity">Activity</TabsTrigger>
                </TabsList>
                <TabsContent value="sizes">
                  <LengthUnitSelect />
                  <DataTable caption="Sizes and prices" columns={columns} data={product.variants} getRowId={(v) => String(v.id)} />
                </TabsContent>
                <TabsContent value="photos">
                  <ProductPhotos productId={product.id} mainPhotoId={product.mainPhotoId} canEdit={product.canEdit} />
                </TabsContent>
                <TabsContent value="activity">
                  <RecordActivity type="product" id={product.id} />
                </TabsContent>
              </Tabs>
            </CardBody>
          </Card>
        }
        aside={
          <div className={styles.stack}>
            <Card>
              <CardBody>
                <div className={`${styles.thumb} ${styles.heroPhoto}`}>
                  {product.mainPhotoId ? <img src={attachmentUrl(product.mainPhotoId)} alt={product.name} /> : <Image size={40} aria-hidden="true" />}
                </div>
              </CardBody>
            </Card>
            <Card>
              <CardHeader title="Summary" />
              <CardBody>
                <KeyValueList rows={rows} />
              </CardBody>
            </Card>
            {product.description && (
              <Card>
                <CardHeader title="Printed on quotations" />
                <CardBody>
                  <p className={styles.notes}>{product.description}</p>
                </CardBody>
              </Card>
            )}
          </div>
        }
      />
    </>
  )
}
