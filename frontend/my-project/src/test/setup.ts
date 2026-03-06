import '@testing-library/jest-dom/vitest'

Object.defineProperty(window.HTMLElement.prototype, 'scrollTo', {
  value() {},
  writable: true,
})

Object.defineProperty(window.HTMLElement.prototype, 'scrollIntoView', {
  value() {},
  writable: true,
})

Object.defineProperty(window, 'confirm', {
  value: () => true,
  writable: true,
})

Object.defineProperty(window, 'prompt', {
  value: () => '',
  writable: true,
})
