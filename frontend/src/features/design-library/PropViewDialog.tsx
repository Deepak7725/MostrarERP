import { Component, lazy, Suspense, useState, type ReactNode } from 'react'
import { Image } from 'lucide-react'
import { Dialog, Notice, Spinner } from '../../shared/ui'
import { attachmentUrl } from '../../shared/records/recordsApi'
import { formatSize, useLengthUnit } from '../../shared/length/lengthUnit'
import { modelUrl, propSize, type DesignLibrary, type DesignProp, type PaletteColour } from './designLibraryApi'
import { Swatch } from './LibraryParts'
import styles from './DesignLibrary.module.css'

const ModelView = lazy(() => import('./ModelView'))

/**
 * View 3D (task D.1b, docs/06 §5.2): the prop's model beside its product photo, scaled to the catalogue height,
 * with palette swatches to try the "body" and "metal" colours. Without a model it shows the grey block of the real size.
 */
export function PropViewDialog({ prop, library, onClose }: { prop: DesignProp; library: DesignLibrary; onClose: () => void }) {
  const colours = library.colours.filter((c) => c.isActive && c.usedFor.includes('Prop'))
  const theme = library.themes.find((t) => t.isActive)
  const byId = (id: number | undefined) => colours.find((c) => c.id === id)
  const [body, setBody] = useState(() => byId(theme?.picks.PropBody) ?? colours.find((c) => c.material !== 'Metal'))
  const [metal, setMetal] = useState(() => byId(theme?.picks.PropMetal) ?? colours.find((c) => c.material === 'Metal'))
  const unit = useLengthUnit()
  const hasModel = prop.source === 'Uploaded'
  const modelSize = prop.modelHeightMm && prop.modelLengthMm && prop.modelWidthMm
    ? formatSize([prop.modelHeightMm, prop.modelLengthMm, prop.modelWidthMm], unit)
    : null

  return (
    <Dialog
      open
      wide
      onOpenChange={(open) => !open && onClose()}
      title={`${prop.productName} · ${prop.variantLabel}`}
      description={`${prop.productCode} · ${propSize(prop, unit) ?? 'Size missing in Products'} (H × L × D)`}
    >
      <div className={styles.stack}>
        {prop.sizeWarning && <Notice tone="warn">{prop.sizeWarning}</Notice>}
        {!hasModel && <Notice tone="info">No 3D model yet. Until one is uploaded, designs show this grey block of the real size.</Notice>}
        <div className={styles.viewer}>
          <div className={styles.stage} role="img" aria-label={`3D view of ${prop.productName}${hasModel ? '' : ' (grey block)'}`}>
            <ViewProblem>
              <Suspense fallback={<span className={styles.stageNote}><Spinner /> Loading the 3D view…</span>}>
                <ModelView
                  url={hasModel ? modelUrl(prop) : null}
                  lengthMm={prop.lengthMm}
                  widthMm={prop.widthMm}
                  heightMm={prop.heightMm}
                  body={body && { hex: body.hex, material: body.material }}
                  metal={metal && { hex: metal.hex, material: metal.material }}
                />
              </Suspense>
            </ViewProblem>
          </div>
          <span className={styles.thumb}>
            {prop.photoId ? <img src={attachmentUrl(prop.photoId)} alt={`Photo of ${prop.productName}`} /> : <Image size={32} aria-label="No photo" />}
          </span>
        </div>
        <p className={styles.meta}>
          Drag to turn, scroll or pinch to zoom. Squares are 1 cm, darker lines every 10 cm.
          {modelSize && ` Model as made: ${modelSize}, scaled to the catalogue height.`}
        </p>
        {hasModel && (
          <div className={styles.grid}>
            <PartPicker label="Body" colours={colours} value={body} onChange={setBody} />
            <PartPicker label="Metal" colours={colours} value={metal} onChange={setMetal} />
          </div>
        )}
        {hasModel && <p className={styles.meta}>Only parts named “body” or “metal” in the model change colour. Trying colours here saves nothing.</p>}
      </div>
    </Dialog>
  )
}

function PartPicker({ label, colours, value, onChange }: {
  label: string
  colours: PaletteColour[]
  value: PaletteColour | undefined
  onChange: (c: PaletteColour) => void
}) {
  return (
    <fieldset className={styles.partPicker}>
      <legend className={styles.meta}>{`${label}: ${value?.name ?? 'model colour'}`}</legend>
      <div className={styles.swatchRow}>
        {colours.map((c) => (
          <button
            key={c.id}
            type="button"
            className={styles.swatchButton}
            aria-pressed={value?.id === c.id}
            aria-label={`${label} ${c.name}`}
            title={c.name}
            onClick={() => onChange(c)}
          >
            <Swatch hex={c.hex} />
          </button>
        ))}
      </div>
    </fieldset>
  )
}

/** A model that cannot be loaded or drawn shows a line instead of breaking the page (also the unit preview, task D.12). */
export class ViewProblem extends Component<{ children: ReactNode; message?: string }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    return this.state.failed
      ? <span className={styles.stageNote}>{this.props.message ?? 'Could not show this model. Upload it again, or check that this device can show 3D.'}</span>
      : this.props.children
  }
}
