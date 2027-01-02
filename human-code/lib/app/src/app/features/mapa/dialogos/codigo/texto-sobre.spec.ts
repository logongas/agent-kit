import { textoSobre } from './texto-sobre';

describe('textoSobre', () => {
  it.each(['#ffffff', '#f99b1c', '#5bb8f5', '#ff8fa8', '#7d92aa'])('en %s, oscuro', (color) => {
    expect(textoSobre(color)).toBe('oscuro');
  });
  it.each(['#000000', '#3a5068'])('en %s, claro', (color) => {
    expect(textoSobre(color)).toBe('claro');
  });
});
