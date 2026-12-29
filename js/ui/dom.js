// Small helpers for building screens. Text is always added as text, never as page code,
// so nothing inside a bank file can run.

export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false || key === 'value') continue;
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else if (value === true) el[key] = true;
    else el.setAttribute(key, value);
  }
  el.append(...children.flat(3).filter((c) => c !== null && c !== undefined && c !== false && c !== ''));
  if (props.value !== undefined) el.value = props.value;
  return el;
}

export const button = (label, onclick, kind = '') =>
  h('button', { type: 'button', class: `button ${kind}`, onclick }, label);

export const card = (title, ...children) =>
  h('section', { class: 'card' }, title && h('h2', {}, title), ...children);

export const note = (text) => h('p', { class: 'muted' }, text);

export const field = (label, control) => h('label', { class: 'field' }, h('span', {}, label), control);

export const select = (options, value, props = {}) =>
  h('select', { ...props, value }, options.map(([v, label]) => h('option', { value: v }, label)));

let toastTimer;
export function toast(text, isError = false) {
  const el = document.getElementById('toast');
  el.textContent = text;
  el.className = isError ? 'show error' : 'show';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = ''; }, isError ? 8000 : 4000);
}

// Runs an action and shows a message if it fails.
export async function act(action, done) {
  try {
    await action();
    if (done) toast(done);
    return true;
  } catch (error) {
    toast(error.message || error.name || 'Something went wrong.', true);
    return false;
  }
}

// A pop-up sheet. build(close) returns its contents; the promise gives what close() got.
export function openDialog(title, build) {
  return new Promise((resolve) => {
    let result;
    const dialog = h('dialog', { class: 'sheet' });
    const close = (value) => {
      result = value;
      dialog.close();
    };
    dialog.append(h('h2', {}, title), ...[build(close)].flat(3).filter(Boolean));
    dialog.addEventListener('close', () => {
      dialog.remove();
      resolve(result);
    });
    document.body.append(dialog);
    dialog.showModal();
  });
}

export const confirmDialog = (title, text, yes, kind = '') => openDialog(title, (close) => [
  h('p', {}, text),
  button(yes, () => close(true), kind),
  button('Cancel', () => close(false), 'secondary'),
]);
