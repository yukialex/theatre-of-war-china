// Playing pieces for 三國: this game's own silhouettes, in a 48x48 box; the base sits at the bottom (y 38..46).
export const PIECES: Record<string, string> = {
  // 步兵: soldier with a round shield and a spear
  inf: 'M22 5.5a3.6 3.6 0 1 1 0 7.2 3.6 3.6 0 1 1 0-7.2zM17.5 14h9l2 9.5-2.6.6-1.2-4.8V37h-3.4v-9h-.6v9h-3.4V19.4l-1.6 5.6-2.6-.7zM29.6 4.5h1.6v33h-1.6zM30.4 2l2.2 5h-4.4zM10 19.5a6.5 6.5 0 1 1 0 13 6.5 6.5 0 1 1 0-13z',
  // 弓弩手: kneeling crossbowman aiming to the right
  bow: 'M15 9.5a3.4 3.4 0 1 1 0 6.8 3.4 3.4 0 1 1 0-6.8zM11 18h8.5l3.5 6.5h-3.3L18 22v7l5.6 1.6V37h-3.4v-3.6L13 31.5V37H9.6V24zM20 23h16.5v2.4H20zM33 15.5c3 2.8 3 10.2 0 13l-1.5-1.2c2.2-2.4 2.2-8.2 0-10.6z',
  // 騎兵: horse and rider with a lance
  arm: 'M23 4.5a3 3 0 1 1 0 6 3 3 0 1 1 0-6zM20.5 11.5h6l1.4 7.5H19.6zM7 22.5c2.5-2 6-3 10-3h13l3.5-5.5 3 1.2 3.5 3.8-1 2.6-3.6-1.4-1.8 3v4.4l1.4 9.4h-3l-1.8-8.4h-11l-2.6 8.4h-3l1.8-9.6c-2.6-.6-4.4-2-5.6-4l-2 2.4zM29 3.5l1.4.4-6.6 21.6-1.4-.4z',
  // 衝車: wheeled ram under a sloped roof
  siege: 'M6 20l9-9h18l9 9v3H6zM9 23h30v9H9zM4 25h8v3H4zM12 26h24v2.5H12zM13 33a4.5 4.5 0 1 1 0 9 4.5 4.5 0 1 1 0-9zM35 33a4.5 4.5 0 1 1 0 9 4.5 4.5 0 1 1 0-9z',
  // 將領: mounted figure under a tall command banner
  gen: 'M13 3.5h2.6v34H13zM15.6 4h17.5l-4.4 6 4.4 6H15.6zM24.5 18.5a3.2 3.2 0 1 1 0 6.4 3.2 3.2 0 1 1 0-6.4zM20 26.5h9.6l2.4 10.5h-3.6l-1.6-6.4-1.4 6.4h-3l-1.4-6.4-1.6 6.4h-2z',
  // 運船: flat-bottomed boat with a square sail
  tr: 'M3 28.5h42l-6.5 8.5h-29zM22.6 8h2.4v20.5h-2.4zM11 10.5h11.6v15H11zM25 10.5h11.6v15H25z',
  // 艨艟: low, roofed assault junk with oars
  mc: 'M3 27h42l-5 8H8zM9 20.5h28l3 6.5H6zM14 15.5h18l2 5H12zM9 35.5l-3 5h2l3-5zM17 35.5l-2 5h2l2-5zM25 35.5l-1 5h2l1-5zM33 35.5v5h2v-5z',
  // 樓船: tall tower ship with stacked decks and a banner
  bb: 'M2 29h44l-6.5 8.5H8.5zM7 23h34v6H7zM11 17h26v6H11zM15 11h18v6H15zM23 3h2v8h-2zM25 3.5h8l-2.4 3 2.4 3h-8z',
  // 郡府: walled gate with a two-roofed tower
  ic: 'M5 38V22h38v16H29v-7a5 5 0 0 0-10 0v7zM8 16h32l3 6H5zM13 10h22l2.5 6h-27zM17 6h14v4H17z',
};
