/**
 * Set de íconos de la interfaz (trazo 1.75 en cuadrícula de 24 px, estilo "essentials").
 * Para usar el set de Figma (Waffle Designs · Icon Set 02 Essentials), exporta cada ícono
 * como SVG de 24×24 y pega aquí el contenido interno del <svg> con el mismo nombre.
 */
export const ICONS = {
  water:
    '<path d="M12 3.5c-3.2 4.3-6 7.7-6 11a6 6 0 0 0 12 0c0-3.3-2.8-6.7-6-11Z"/><path d="M9.2 15.2a2.9 2.9 0 0 0 2.8 2.6"/>',
  power: '<path d="M13.2 2.8 5.5 13.5h5.8l-.9 7.7 7.7-10.7h-5.8l.9-7.7Z"/>',
  pin: '<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11Z"/><circle cx="12" cy="10" r="2.4"/>',
  locate:
    '<circle cx="12" cy="12" r="3.2"/><circle cx="12" cy="12" r="7.5"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22"/>',
  users:
    '<circle cx="9" cy="8.5" r="3.2"/><path d="M3.5 19.5c.6-3 2.8-4.8 5.5-4.8s4.9 1.8 5.5 4.8"/><path d="M15.5 5.6a3.2 3.2 0 0 1 0 5.8M17.5 14.9c1.6.6 2.7 2.2 3 4.6"/>',
  check: '<path d="m4.5 12.5 4.8 4.8 10.2-10.6"/>',
  checkCircle: '<circle cx="12" cy="12" r="9"/><path d="m8 12.3 2.8 2.8 5.2-5.4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  edit: '<path d="M4 20h4.2L19 9.2a2.1 2.1 0 0 0 0-3L17.8 5a2.1 2.1 0 0 0-3 0L4 15.8V20Z"/><path d="m13.5 6.5 4 4"/>',
  trash:
    '<path d="M4.5 6.5h15M9.5 6.5V4.8c0-.7.5-1.3 1.3-1.3h2.4c.8 0 1.3.6 1.3 1.3v1.7"/><path d="m6.5 6.5.8 12.2c.1 1 .9 1.8 1.9 1.8h5.6c1 0 1.8-.8 1.9-1.8l.8-12.2"/>',
  camera:
    '<path d="M4 8.5c0-1 .8-1.8 1.8-1.8h2l1.4-2.2h5.6l1.4 2.2h2c1 0 1.8.8 1.8 1.8v9.2c0 1-.8 1.8-1.8 1.8H5.8c-1 0-1.8-.8-1.8-1.8V8.5Z"/><circle cx="12" cy="13" r="3.4"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.2 2"/>',
  layers: '<path d="m12 3.5 9 4.8-9 4.8-9-4.8 9-4.8Z"/><path d="m3 12.4 9 4.8 9-4.8M3 16.4l9 4.8 9-4.8"/>',
  globe:
    '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.4 2.5 3.6 5.5 3.6 9s-1.2 6.5-3.6 9c-2.4-2.5-3.6-5.5-3.6-9S9.6 5.5 12 3Z"/>',
  megaphone:
    '<path d="M4 10v4c0 .6.4 1 1 1h2.5L14 19V5L7.5 9H5c-.6 0-1 .4-1 1Z"/><path d="M17.5 9a4 4 0 0 1 0 6M7.5 15l1.2 4.5"/>',
  chevronUp: '<path d="m6 15 6-6 6 6"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3"/>',
} as const;

export type IconName = keyof typeof ICONS;

export function iconSvg(name: IconName, size = 20, strokeWidth = 1.75) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;
}
