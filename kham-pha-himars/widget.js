import { mountHimarsGraphics } from './js/controller.mjs';
import { markup } from './js/markup.mjs';

const stylesheet = new URL('./css/widget.css', import.meta.url);

// Each mount has its own SVG definitions and styles, while scrolling uses the host page.
async function mountWidget(host) {
  if (host.shadowRoot) return;
  const root = host.attachShadow({ mode: 'open' });
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = stylesheet.href;
  const loaded = new Promise((resolve, reject) => {
    link.addEventListener('load', resolve, { once: true });
    link.addEventListener('error', () => reject(new Error('Không tải được CSS của widget.')), { once: true });
  });
  root.append(link);
  await loaded;

  const template = document.createElement('template');
  template.innerHTML = markup;
  for (const image of template.content.querySelectorAll('img')) {
    image.src = new URL(image.getAttribute('src'), import.meta.url).href;
  }
  root.append(template.content);
  mountHimarsGraphics(root, host.dataset.modelUrl);
}

for (const host of document.querySelectorAll('[data-himars-widget="kham-pha-himars"]')) {
  mountWidget(host).catch(error => {
    host.shadowRoot.append('Không tải được đồ họa.');
    console.error(error);
  });
}
