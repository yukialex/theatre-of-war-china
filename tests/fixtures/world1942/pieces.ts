// Playing pieces for the 1942 scenario: this game's own silhouettes.
// silhouettes in a 48x48 box; the base sits at the bottom (y 38..46)
export const PIECES: Record<string, string> = {
  // soldier: helmet, body, rifle across the shoulder
  inf: 'M22 6c3.4 0 6 1.9 6.4 4.6H15.6C16 7.9 18.6 6 22 6zM17.5 11.5h9l-.6 3.1c-.5 1.7-2 2.8-3.9 2.8s-3.4-1.1-3.9-2.8zM16 18.5h12l2.2 9.5-2.8.6-1.4-5.4v13.3h-3.6v-8h-.8v8H18V23.4l-1.2 5.2-2.7-.6zM28.5 9.2l1.4-.4 3.8 17.4-1.4.3z',
  // tank: hull, tracks, turret and gun
  arm: 'M6 27h36l-3.6 8.5H9.6zM9 29.5a2.2 2.2 0 1 0 0 .01zM12 22h20l2.5 5H10.5zM17 16.5h11.5l2 5.5h-15zM29.5 18.2h13v2h-13z',
  // fighter seen from above: slim fuselage, straight wings, small tail
  ftr: 'M24 4c1.6 0 2.6 2 2.6 4.6v8.6l15.4 5v3.4l-15.4-2.4v8.6l5.4 3.6v2.6L24 35.6l-8 2.4v-2.6l5.4-3.6v-8.6L6 25.6v-3.4l15.4-5V8.6C21.4 6 22.4 4 24 4z',
  // bomber from above: long fuselage, broad wings, four engine pods
  bmb: 'M24 3c1.8 0 2.8 2.2 2.8 5v8.4L45 20.6v3.6l-18.2-1.6V33l6.4 3.4v2.8L24 37.4l-9.2 1.8v-2.8L21.2 33V22.6L3 24.2v-3.6l18.2-4.2V8c0-2.8 1-5 2.8-5zM10 18.4h3.2v4.8H10zM15.4 17.2h3.2V22h-3.2zM29.4 17.2h3.2V22h-3.2zM34.8 18.4H38v4.8h-3.2z',
  // AA gun: wheeled mount with a steep barrel
  aa: 'M12 30h24l-2 5H14zM19 24h10l2 6H17zM22.8 25.5 34.6 7.4l2.4 1.6-11.6 18zM13.5 33.5a3 3 0 1 0 6 0 3 3 0 1 0-6 0zM28.5 33.5a3 3 0 1 0 6 0 3 3 0 1 0-6 0z',
  // battleship: long hull, two turrets fore and aft, tall superstructure
  bb: 'M3 28h42l-5 7H8zM8 25h8v3H8zM9 23.6h8.6v1.4H9zM32 25h8v3h-8zM30.4 23.6H39v1.4h-8.6zM19 20h10v8H19zM21 14h6v6h-6zM23 9h2v5h-2z',
  // carrier: flat deck overhanging the hull, island on the right
  cv: 'M2 25h44v3H2zM5 28h38l-4 7H9zM31 18h6v7h-6zM33 14h2v4h-2z',
  // transport: high bow, cargo holds, derricks and a funnel
  tr: 'M4 27h40l-4.5 8h-31zM7 21h8v6H7zM19 21h8v6h-8zM30 19h9v8h-9zM33 14h3v5h-3zM16.6 12l.9-.4 4 9-.9.4zM8.2 13l.9.4-2.6 7.6-.9-.3z',
  // submarine: low cigar hull, conning tower, periscope
  sub: 'M4 29c0-2.2 2-3.6 5-3.6h30c3.4 0 6 1.6 6 3.6s-2.6 3.6-6 3.6H9c-3 0-5-1.4-5-3.6zM20 20h8l1.4 5.4H18.6zM23 13h1.6v7H23zM23 13h4v1.4h-4z',
  // industrial complex: saw-tooth roof and chimney
  ic: 'M6 36V22l7 5v-5l7 5v-5l7 5V12h5v24zM34 36V8h4v28z',
};
