const isEmpty = (el: Element): boolean => (el.textContent ?? '').trim() === '' && !el.querySelector('input,button,svg,img,canvas');

/** The ids of the pages with something in them. */
export const filledPages = (el: ParentNode): Set<string> => new Set([...el.querySelectorAll('[data-page]')].filter(p => !isEmpty(p)).map(p => p.getAttribute('data-page')!));
