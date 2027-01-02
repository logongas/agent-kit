/** Los .svg se importan como texto: lo dice `loader` en angular.json. */
declare module '*.svg' {
  const texto: string;
  export default texto;
}
