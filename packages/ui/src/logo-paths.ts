/**
 * Vector geometry of the MSINGI logo, redrawn from MSINGI_Architectural_Logo.png.
 * Mark viewBox: 0 0 120 100. Pillar width (26) is also the minimum clear space.
 * The beam is always brand orange; never recolour it or stretch the mark.
 */
export const MARK = {
  viewBox: '0 0 120 100',
  leftPillar: 'M0 18L26 2V100H0Z',
  beam: 'M28 2L70 28V100H52V41L28 26Z',
  rightPillar: 'M72 15.6L94 2L120 18V100H94V26L72 39.6Z',
} as const;

/** Squared heavy wordmark, viewBox 0 0 103 20, drawn as paths so it needs no font. */
export const WORDMARK = {
  viewBox: '0 0 103 20',
  d: [
    'M0 0h5v20H0zM17 0h5v20h-5zM5 0l6 7 6-7v7l-6 7-6-7z', // M
    'M26 0h16v5H26zM26 0h5v12.5h-5zM26 7.5h16v5H26zM37 7.5h5V20h-5zM26 15h16v5H26z', // S
    'M46 0h5v20h-5z', // I
    'M55 0h5v20h-5zM68 0h5v20h-5zM55 0h5l13 20h-5z', // N
    'M77 0h17v5H77zM77 0h5v20h-5zM77 15h17v5H77zM89 8h5v12h-5zM85 8h9v4.5h-9z', // G
    'M98 0h5v20h-5z', // I
  ].join(''),
} as const;

export const PILLAR_WIDTH = 26;
