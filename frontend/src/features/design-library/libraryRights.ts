import { SCREENS, usePermission } from '../auth/permissions'

/** Rights on the libraries row (Owner: all; Salesperson: view). */
export function useLibraryRights() {
  return {
    canCreate: usePermission(SCREENS.siteDesignLibraries, 'create'),
    canEdit: usePermission(SCREENS.siteDesignLibraries, 'edit'),
    canDelete: usePermission(SCREENS.siteDesignLibraries, 'delete'),
  }
}
