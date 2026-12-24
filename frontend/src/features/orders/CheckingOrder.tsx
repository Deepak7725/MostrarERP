import { Button, NextStep } from '../../shared/ui'

/** While a record reads its order, which can change the step: neutral words and a button that waits, so nothing changes under a finger (task G.6). */
export const CheckingOrder = () => (
  <NextStep state={{ kind: 'next', text: 'checking the order…' }} action={<Button variant="primary" loading>Next step</Button>} />
)
