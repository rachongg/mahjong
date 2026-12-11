/** Tiny DOM helpers. */
export const $ = (id) => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} not found`);
  return el;
};

const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
/** Escape text for use in HTML, e.g. player names typed by other people. */
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ESCAPES[c]);
