import { OpcionMenu } from '../menu-lateral/opciones-menu';
import { ATRIBUTO_SIN_ROBOT, nombreDeVista, objetivoDeRobot, posicionDeRobot } from './robot-objetivo';

/** jsdom devuelve rectángulos vacíos: se da por buena cualquier artefacto salvo los marcados con `.sin-tamano`. */
const conTamano = (el: Element) => !el.classList.contains('sin-tamano');

describe('objetivoDeRobot', () => {
  const pagina = (html: string) => {
    document.body.innerHTML = html;
    return (selector: string) => document.querySelector(selector)!;
  };

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('sin destino o con un destino que no es un elemento devuelve null', () => {
    expect(objetivoDeRobot(null, conTamano)).toBeNull();
    expect(objetivoDeRobot(document, conTamano)).toBeNull();
  });

  it('devuelve el [data-ask] más cercano hacia arriba', () => {
    const q = pagina('<section data-ask="vista"><div data-ask="entidad Cuenta" id="e"><p><span id="s">x</span></p></div></section>');
    expect(objetivoDeRobot(q('#s'), conTamano)).toBe(q('#e'));
  });

  it('si el propio destino tiene data-ask, lo devuelve', () => {
    const q = pagina('<div data-ask="a"><b data-ask="b" id="b">x</b></div>');
    expect(objetivoDeRobot(q('#b'), conTamano)).toBe(q('#b'));
  });

  it('sin ningún [data-ask] devuelve null', () => {
    const q = pagina('<div><p id="p">x</p></div>');
    expect(objetivoDeRobot(q('#p'), conTamano)).toBeNull();
  });

  it('dentro de [data-sin-robot] devuelve null aunque haya un data-ask', () => {
    const q = pagina(`<div data-ask="a"><div ${ATRIBUTO_SIN_ROBOT} data-ask="b"><span id="s">x</span></div></div>`);
    expect(objetivoDeRobot(q('#s'), conTamano)).toBeNull();
  });

  it('el atributo que excluye es data-sin-robot', () => {
    expect(ATRIBUTO_SIN_ROBOT).toBe('data-sin-robot');
  });

  it('dentro de un boceto grande (.c-wireframe) devuelve null', () => {
    const q = pagina('<div data-ask="pantalla P-01"><div class="c-wireframe"><span id="s">x</span></div></div>');
    expect(objetivoDeRobot(q('#s'), conTamano)).toBeNull();
  });

  it('dentro de una miniatura (.c-wireframe--mini) sí devuelve el artefacto', () => {
    const q = pagina('<div data-ask="pantalla P-01" id="p"><div class="c-wireframe c-wireframe--mini"><span id="s">x</span></div></div>');
    expect(objetivoDeRobot(q('#s'), conTamano)).toBe(q('#p'));
  });

  it('salta un [data-ask] sin tamaño y devuelve el siguiente ancestro con tamaño', () => {
    const q = pagina('<div data-ask="fuera" id="f"><div data-ask="dentro" class="sin-tamano"><span id="s">x</span></div></div>');
    expect(objetivoDeRobot(q('#s'), conTamano)).toBe(q('#f'));
  });

  it('salta varios sin tamaño seguidos', () => {
    const q = pagina(
      '<div data-ask="a" id="a"><div data-ask="b" class="sin-tamano"><div data-ask="c" class="sin-tamano"><i id="i">x</i></div></div></div>',
    );
    expect(objetivoDeRobot(q('#i'), conTamano)).toBe(q('#a'));
  });

  it('si ninguno tiene tamaño devuelve null', () => {
    const q = pagina('<div data-ask="a" class="sin-tamano"><div data-ask="b" class="sin-tamano"><i id="i">x</i></div></div>');
    expect(objetivoDeRobot(q('#i'), conTamano)).toBeNull();
  });

  it('por defecto exige un rectángulo con ancho y alto', () => {
    const q = pagina('<div data-ask="a" id="a"><i id="i">x</i></div>');
    const artefacto = q('#a');
    // jsdom: rectángulo vacío
    expect(objetivoDeRobot(q('#i'))).toBeNull();
    artefacto.getBoundingClientRect = () => ({ width: 10, height: 10 }) as DOMRect;
    expect(objetivoDeRobot(q('#i'))).toBe(artefacto);
    artefacto.getBoundingClientRect = () => ({ width: 10, height: 0 }) as DOMRect;
    expect(objetivoDeRobot(q('#i'))).toBeNull();
  });
});

describe('posicionDeRobot', () => {
  const ventana = { ancho: 1000, alto: 800 };

  it('en el interior pone el botón en la esquina superior derecha del artefacto', () => {
    expect(posicionDeRobot({ right: 500, top: 300 }, ventana)).toEqual({ left: 486, top: 290 });
  });

  it('en el borde izquierdo se clava en 4', () => {
    expect(posicionDeRobot({ right: 5, top: 300 }, ventana).left).toBe(4);
  });

  it('en el borde derecho se clava en ancho - 30', () => {
    expect(posicionDeRobot({ right: 5000, top: 300 }, ventana).left).toBe(970);
  });

  it('en el borde superior se clava en 4', () => {
    expect(posicionDeRobot({ right: 500, top: 2 }, ventana).top).toBe(4);
  });

  it('en el borde inferior se clava en alto - 30', () => {
    expect(posicionDeRobot({ right: 500, top: 5000 }, ventana).top).toBe(770);
  });

  it('las cuatro esquinas a la vez', () => {
    expect(posicionDeRobot({ right: -50, top: -50 }, ventana)).toEqual({ left: 4, top: 4 });
    expect(posicionDeRobot({ right: 9999, top: -50 }, ventana)).toEqual({ left: 970, top: 4 });
    expect(posicionDeRobot({ right: -50, top: 9999 }, ventana)).toEqual({ left: 4, top: 770 });
    expect(posicionDeRobot({ right: 9999, top: 9999 }, ventana)).toEqual({ left: 970, top: 770 });
  });
});

describe('nombreDeVista', () => {
  it('toma el título del menú del primer segmento', () => {
    expect(nombreDeVista('/pendiente/S-01')).toBe('Pendiente');
    expect(nombreDeVista('/casos/ESC-11')).toBe('Casos de uso');
  });

  it('ignora la query y el hash', () => {
    expect(nombreDeVista('/diagramas-entidades/Cuentas?entidad=X')).toBe('Diagramas de entidades');
    expect(nombreDeVista('/pendiente#S-01')).toBe('Pendiente');
    expect(nombreDeVista('/pendiente?a=b#c')).toBe('Pendiente');
  });

  it('decodifica el segmento', () => {
    const opciones = [{ id: 'a b', titulo: 'Con espacio' }] as unknown as readonly OpcionMenu[];
    expect(nombreDeVista('/a%20b/x', opciones)).toBe('Con espacio');
  });

  it('un segmento mal codificado se compara tal cual y da Explorador', () => {
    expect(nombreDeVista('/%E0%A4%A')).toBe('Explorador');
  });

  it('una URL vacía, la raíz o una desconocida da Explorador', () => {
    expect(nombreDeVista('')).toBe('Explorador');
    expect(nombreDeVista('/')).toBe('Explorador');
    expect(nombreDeVista('/nada/x')).toBe('Explorador');
  });

  it('usa las opciones que se le pasen', () => {
    const opciones = [{ id: 'x', titulo: 'Equis' }] as unknown as readonly OpcionMenu[];
    expect(nombreDeVista('/x', opciones)).toBe('Equis');
    expect(nombreDeVista('/pendiente', opciones)).toBe('Explorador');
  });
});
