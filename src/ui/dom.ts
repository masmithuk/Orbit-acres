type AttrValue = string | number | boolean | null | undefined | EventListener;
export type Attrs = Record<string, AttrValue> | null;
export type Child = Node | string | number | null | false | undefined;

/** Tiny element builder: `on*` attrs are listeners, `class` sets className, false/null attrs are skipped. */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs?: Attrs,
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v === null || v === undefined || v === false) continue;
    if (typeof v === 'function') {
      if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    } else if (k === 'class') el.className = String(v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children) {
    if (c === null || c === false || c === undefined) continue;
    el.append(typeof c === 'number' ? String(c) : c);
  }
  return el;
}
