// Playing pieces for 戰國: the 三國 silhouettes, and a chariot of this era's own, in a 48x48 box with the base
// at the bottom (y 38..46).
import { PIECES as SANGUO } from '../sanguo/pieces';

export const PIECES: Record<string, string> = {
  ...SANGUO,
  // 戰車: a two-horse chariot with a driver and a halberdier, wheel to the rear
  chariot: 'M30 6a3 3 0 1 1 0 6 3 3 0 1 1 0-6zM36 4.5a2.6 2.6 0 1 1 0 5.2 2.6 2.6 0 1 1 0-5.2zM27.5 13h10l1 8h-12zM39.5 3l1.4.3-3.4 16-1.4-.3zM24 21h18v3H24zM33 24a7 7 0 1 1 0 14 7 7 0 1 1 0-14zm0 3a4 4 0 1 0 0 8 4 4 0 1 0 0-8zM4 20.5c2-1.6 4.6-2.4 7.6-2.4h6.4l3-4 2.6 1 1.8 2.6-.8 2-2.4-.8-1.4 2.2v3.2l1 8.7h-2.6l-1.3-7.4h-5.8l-1.9 7.4H9.6l1.4-7.6c-2-.5-3.4-1.6-4.3-3.1l-1.6 1.8zM16 22.5h9.5v1.8H16z',
};
