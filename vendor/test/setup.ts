import { cleanup, configure } from '@testing-library/react';
import { afterEach } from 'vitest';

// How long something may take to appear on a busy machine. What must not appear is not affected.
configure({ asyncUtilTimeout: 5_000 });
afterEach(cleanup);

// jsdom lacks these browser features. Real behaviour is checked in a browser.
window.scrollTo = () => undefined;
window.matchMedia = (query) =>
  Object.assign(new EventTarget(), {
    matches: false,
    media: query,
    onchange: null,
    addListener: () => undefined,
    removeListener: () => undefined,
  });
HTMLDialogElement.prototype.showModal = function showModal() {
  this.open = true;
  this.querySelector<HTMLElement>('button')?.focus();
};
HTMLDialogElement.prototype.show = function show() {
  this.showModal();
};
HTMLDialogElement.prototype.close = function close() {
  this.open = false;
};
