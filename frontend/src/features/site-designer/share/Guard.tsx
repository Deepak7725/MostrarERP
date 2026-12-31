import { Component, type ReactNode } from 'react'

/** The 3D part did not start (no WebGL after all, or the download failed): kind words in place of the app's crash page. */
export class Guard extends Component<{ children: ReactNode; instead: ReactNode }, { failed: boolean }> {
  override state = { failed: false }
  static getDerivedStateFromError = () => ({ failed: true })
  override render = () => (this.state.failed ? this.props.instead : this.props.children)
}
