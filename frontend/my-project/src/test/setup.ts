import '@testing-library/jest-dom/vitest'

Object.defineProperty(window.HTMLElement.prototype, 'scrollTo', {
  value() {},
  writable: true,
})

Object.defineProperty(window, 'confirm', {
  value: () => true,
  writable: true,
})
