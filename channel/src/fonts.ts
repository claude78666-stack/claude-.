import {continueRender, delayRender, staticFile} from 'remotion';

// Fonts ship in public/fonts, so rendering needs no internet.
const FACES: [string, string, string][] = [
  ['Bangers', 'fonts/bangers-latin-400-normal.woff2', '400'],
  ['Anton', 'fonts/anton-latin-400-normal.woff2', '400'],
  ['Inter', 'fonts/inter-latin-800-normal.woff2', '800'],
];

if (typeof document !== 'undefined') {
  for (const [family, file, weight] of FACES) {
    const handle = delayRender(`font ${family}`);
    const face = new FontFace(family, `url(${staticFile(file)})`, {weight});
    face
      .load()
      .then((f) => {
        document.fonts.add(f);
        continueRender(handle);
      })
      .catch(() => continueRender(handle));
  }
}

export const DISPLAY = 'Bangers, Impact, sans-serif';
export const BLOCK = 'Anton, Impact, sans-serif';
export const BODY = 'Inter, Arial, sans-serif';
