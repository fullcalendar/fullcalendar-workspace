
type ClassValue = string | undefined | null | false | number /* number ~ 0 */

export function joinClassNames(...args: ClassValue[]): string {
  return args.filter(Boolean).join(' ')
}

export function fracToCssDim(frac: number): string {
  return frac * 100 + '%'
}
