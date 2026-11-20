import type { ReactNode } from 'react'
import { ArrowRightLeft, MapPin, MessageCircle, MessageSquare, Paperclip, Phone, Trash2 } from 'lucide-react'

/** Lines people type (Visit and WhatsApp added in task 1.3). */
export type TypedActivityKind = 'Call' | 'Visit' | 'WhatsApp' | 'Note'

export type ActivityKind = TypedActivityKind | 'StatusChange' | 'FileAdded' | 'FileRemoved'

const KINDS: Record<ActivityKind, { icon: ReactNode; label: string }> = {
  Note: { icon: <MessageSquare size={14} />, label: 'Note' },
  Call: { icon: <Phone size={14} />, label: 'Call' },
  Visit: { icon: <MapPin size={14} />, label: 'Visit' },
  WhatsApp: { icon: <MessageCircle size={14} />, label: 'WhatsApp' },
  StatusChange: { icon: <ArrowRightLeft size={14} />, label: 'Status' },
  FileAdded: { icon: <Paperclip size={14} />, label: 'File added' },
  FileRemoved: { icon: <Trash2 size={14} />, label: 'File removed' },
}

/** The kinds a person can log, in the order they are offered. */
export const TYPED_KINDS: TypedActivityKind[] = ['Call', 'Visit', 'WhatsApp', 'Note']

/** Icon and label of an Activity kind (the timeline and the "Follow-up done" box). */
export const activityKind = (kind: ActivityKind) => KINDS[kind]
