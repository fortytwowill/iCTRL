// exceljs's browser bundle references window.Buffer. Assign the standalone
// `buffer` polyfill (no elliptic dependency) before ExcelJS is imported:
// ES module imports evaluate in declaration order, so importing this module
// first guarantees the global exists when exceljs's UMD factory runs.
import { Buffer } from "buffer";

globalThis.Buffer ??= Buffer;
