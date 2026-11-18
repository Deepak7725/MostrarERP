import { Monitor, Moon, Sun } from 'lucide-react'
import { useTheme, type ThemeChoice } from '../../theme/theme'
import { Button } from '../Button/Button'

const LABEL: Record<ThemeChoice, string> = {
  system: 'Theme: follow system. Switch to light',
  light: 'Theme: light. Switch to dark',
  dark: 'Theme: dark. Switch to follow system',
}

/** Theme button: monitor (follow system) → sun (light) → moon (dark). */
export function ThemeToggle({ className }: { className?: string }) {
  const { theme, cycleTheme } = useTheme()
  const Icon = theme === 'system' ? Monitor : theme === 'light' ? Sun : Moon
  return (
    <Button
      variant="ghost"
      iconOnly
      icon={<Icon />}
      aria-label={LABEL[theme]}
      title={LABEL[theme]}
      onClick={cycleTheme}
      className={className}
    />
  )
}
