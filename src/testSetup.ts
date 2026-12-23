// jsdom은 Safari로 인식되어, 편집기가 Safari에만 쓰는 우회 동작이 켜진다.
// 대상 브라우저인 Windows의 Chrome으로 인식되게 한다.
const CHROME_ON_WINDOWS = {
  vendor: 'Google Inc.',
  platform: 'Win32',
  userAgent:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
}

for (const [name, value] of Object.entries(CHROME_ON_WINDOWS)) {
  Object.defineProperty(navigator, name, { value, configurable: true })
}

// jsdom은 글의 화면 위치를 계산하지 못한다. 편집기가 커서를 따라 화면을 넘길 때 쓴다.
Range.prototype.getClientRects = () => [] as unknown as DOMRectList
Range.prototype.getBoundingClientRect = () => new DOMRect()

// jsdom에는 대화상자를 띄우고 닫는 기능이 없다. 열려 있는지만 흉내 낸다.
HTMLDialogElement.prototype.showModal = function () {
  this.open = true
}
HTMLDialogElement.prototype.close = function () {
  this.open = false
}

// jsdom은 요소의 크기를 계산하지 않으므로 크기가 바뀌었다고 알릴 일도 없다.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
}

// jsdom은 스크롤을 계산하지 않아서 요소를 보이는 곳으로 옮기는 기능이 없다.
Element.prototype.scrollIntoView ??= () => {}
