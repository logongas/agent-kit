// «always»: sin él, en español un número de cuatro cifras va sin punto
const NUMERO = new Intl.NumberFormat('es', { useGrouping: 'always' });

/** Con punto en los miles: 12094 es «12.094». */
export const conPunto = (numero: number): string => NUMERO.format(numero);

/** El nombre de lo que se cuenta, en singular si es uno. */
export const segun = (numero: number, singular: string, plural: string): string =>
  numero === 1 ? singular : plural;
