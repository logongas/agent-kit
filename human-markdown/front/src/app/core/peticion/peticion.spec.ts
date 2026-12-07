import { construirMensaje, contextoDe, FUENTE_DE_VERDAD } from './peticion';

describe('construirMensaje', () => {
  const datos = { titulo: 'Entidades', url: '/entidades/Cuenta', contexto: ['vista «Entidades»', 'entidad Cuenta'], texto: 'Añade un campo' };

  it('son cuatro líneas unidas por saltos de línea', () => {
    expect(construirMensaje(datos).split('\n')).toHaveLength(4);
  });

  it('la primera línea lleva el título y la url', () => {
    expect(construirMensaje(datos).split('\n')[0]).toBe('[human-markdown] Petición de cambio desde «Entidades» (/entidades/Cuenta)');
  });

  it('sin url no pone los paréntesis', () => {
    expect(construirMensaje({ ...datos, url: '' }).split('\n')[0]).toBe('[human-markdown] Petición de cambio desde «Entidades»');
  });

  it('la segunda línea dice cuál es la fuente de verdad', () => {
    const linea = construirMensaje(datos).split('\n')[1];
    expect(linea).toContain(`Fuente de verdad: ${FUENTE_DE_VERDAD}.`);
    expect(linea).toContain('no edites el HTML');
  });

  it('une el contexto con « › »', () => {
    expect(construirMensaje(datos).split('\n')[2]).toBe('Dónde: vista «Entidades» › entidad Cuenta');
  });

  it('un contexto de un solo elemento no lleva separador', () => {
    expect(construirMensaje({ ...datos, contexto: ['vista «X»'] }).split('\n')[2]).toBe('Dónde: vista «X»');
  });

  it('recorta el texto de la petición', () => {
    expect(construirMensaje({ ...datos, texto: '  \n Añade un campo \n ' }).split('\n')[3]).toBe('Petición: Añade un campo');
  });

  it('el texto con saltos de línea propios los conserva', () => {
    expect(construirMensaje({ ...datos, texto: 'uno\ndos' })).toMatch(/Petición: uno\ndos$/);
  });
});

describe('contextoDe', () => {
  let raiz: HTMLElement;

  function montar(html: string): HTMLElement {
    raiz = document.createElement('div');
    raiz.innerHTML = html;
    document.body.appendChild(raiz);
    return raiz;
  }

  afterEach(() => raiz?.remove());

  it('con elemento nulo solo está la vista', () => {
    expect(contextoDe(null, 'Entidades')).toEqual(['vista «Entidades»']);
  });

  it('un elemento sin ningún data-ask por encima solo tiene la vista', () => {
    montar('<div><span id="x"></span></div>');
    expect(contextoDe(raiz.querySelector('#x'), 'Inicio')).toEqual(['vista «Inicio»']);
  });

  it('recoge los data-ask de fuera a dentro', () => {
    montar('<div data-ask="entidad Cuenta"><div data-ask="campo saldo"><span id="x"></span></div></div>');
    expect(contextoDe(raiz.querySelector('#x'), 'Entidades')).toEqual(['vista «Entidades»', 'entidad Cuenta', 'campo saldo']);
  });

  it('el propio elemento con data-ask cuenta', () => {
    montar('<div data-ask="fuera"><p id="x" data-ask="dentro"></p></div>');
    expect(contextoDe(raiz.querySelector('#x'), 'V')).toEqual(['vista «V»', 'fuera', 'dentro']);
  });

  it('salta los data-ask vacíos o en blanco', () => {
    montar('<div data-ask="uno"><div data-ask=""><div data-ask="   "><span id="x" data-ask="dos"></span></div></div></div>');
    expect(contextoDe(raiz.querySelector('#x'), 'V')).toEqual(['vista «V»', 'uno', 'dos']);
  });

  it('no repite etiquetas', () => {
    montar('<div data-ask="igual"><div data-ask="igual"><span id="x" data-ask="otra"></span></div></div>');
    expect(contextoDe(raiz.querySelector('#x'), 'V')).toEqual(['vista «V»', 'igual', 'otra']);
  });

  it('normaliza los espacios y saltos de línea de la etiqueta', () => {
    montar('<div data-ask="  la   regla\n  VAL-01 "><span id="x"></span></div>');
    expect(contextoDe(raiz.querySelector('#x'), 'V')).toEqual(['vista «V»', 'la regla VAL-01']);
  });

  it('no recoge los data-ask de hermanos ni de hijos', () => {
    montar('<div data-ask="padre"><div data-ask="hermano"></div><div id="x"><i data-ask="hijo"></i></div></div>');
    expect(contextoDe(raiz.querySelector('#x'), 'V')).toEqual(['vista «V»', 'padre']);
  });
});
