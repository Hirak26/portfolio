// The champions are plain JavaScript, kept exactly as a visitor reads them
// (they are shown as written, flaws and all, and are not type-checked).
declare module '*.champion.js' {
  const champion: (...given: never[]) => unknown;
  export default champion;
}
