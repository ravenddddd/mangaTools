/**
 * Message catalogs are `.jsonc`: strict JSON plus comments, used to record
 * where a string came from and how a group of them is meant to read.
 *
 * The wildcard covers every `.jsonc`, and the shape is a flat message map.
 */
declare module "*.jsonc" {
  const messages: { [id: string]: string };
  export default messages;
}
