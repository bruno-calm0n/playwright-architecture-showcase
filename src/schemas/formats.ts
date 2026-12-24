const ISO_DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

/**
 * Formatos usados pelos schemas. São poucos e específicos do contrato,
 * o que dispensa a dependência `ajv-formats`.
 */
export const formats = {
  uuid: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
  email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
  /** Data em UTC com milissegundos, como em `Date.prototype.toISOString`. */
  'iso-date-time': (value: string) => ISO_DATE_TIME.test(value) && !Number.isNaN(Date.parse(value)),
  /** Código de erro em maiúsculas, como `EMAIL_TAKEN`. */
  'error-code': /^[A-Z]+(_[A-Z]+)*$/,
};
