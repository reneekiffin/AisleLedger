/** How many categories get a colour of their own before the rest share one. */
export const COLOUR_SLOTS = 8

/**
 * A category's colour follows the category (its place in the list), never how
 * big its budget happens to be, so re-pricing something doesn't repaint it.
 * Shared by the Budget screen and the dashboard chart so "blue" is the same
 * category in both.
 */
export function categoryColour(category, index) {
  return category?.id && index < COLOUR_SLOTS ? `var(--cat-${index + 1})` : 'var(--cat-other)'
}
