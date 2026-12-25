/** The browser tab's name, the most exact part first: "SO/0012 · Orders · Mostrar ERP" (design system §4 Page titles). */
export function setPageTitle(...parts: string[]) {
  document.title = [...parts, 'Mostrar ERP'].join(' · ')
}
