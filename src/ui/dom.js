/** Tiny DOM helpers. */
export const $ = (id) => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} not found`);
  return el;
};

export const fmt = (n) => n.toLocaleString("en-US");
