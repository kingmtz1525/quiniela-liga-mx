import { describe, expect, it, vi, type Mock } from 'vitest'
import {
  closeTopOverlay,
  createBackButtonHandler,
  decideBackAction,
  EXIT_CONFIRM_WINDOW_MS,
  getHistoryIndex,
  hasOverlay,
  registerOverlayCloser,
  type BackButtonHandlerDeps,
} from './backButton'

describe('decideBackAction', () => {
  it('cierra el overlay antes que cualquier otra cosa', () => {
    expect(
      decideBackAction({ overlayOpen: true, historyIndex: 3, lastPressAt: null, now: 1000 }),
    ).toBe('close-overlay')
  })

  it('vuelve atrás cuando el historial puede retroceder', () => {
    expect(
      decideBackAction({ overlayOpen: false, historyIndex: 1, lastPressAt: null, now: 1000 }),
    ).toBe('go-back')
    expect(
      decideBackAction({ overlayOpen: false, historyIndex: 5, lastPressAt: 900, now: 1000 }),
    ).toBe('go-back')
  })

  it('en la raíz pide confirmar la salida al primer atrás', () => {
    expect(
      decideBackAction({ overlayOpen: false, historyIndex: 0, lastPressAt: null, now: 1000 }),
    ).toBe('confirm-exit')
  })

  it('en la raíz sale al segundo atrás dentro de la ventana', () => {
    expect(
      decideBackAction({
        overlayOpen: false,
        historyIndex: 0,
        lastPressAt: 1000,
        now: 1000 + EXIT_CONFIRM_WINDOW_MS,
      }),
    ).toBe('exit')
    expect(
      decideBackAction({ overlayOpen: false, historyIndex: 0, lastPressAt: 1000, now: 2500 }),
    ).toBe('exit')
  })

  it('en la raíz vuelve a pedir confirmación si pasó la ventana', () => {
    expect(
      decideBackAction({
        overlayOpen: false,
        historyIndex: 0,
        lastPressAt: 1000,
        now: 1000 + EXIT_CONFIRM_WINDOW_MS + 1,
      }),
    ).toBe('confirm-exit')
  })
})

describe('pila de overlays', () => {
  it('cierra el último registrado primero y reporta si no hay nada', () => {
    expect(hasOverlay()).toBe(false)
    expect(closeTopOverlay()).toBe(false)
    const order: string[] = []
    const unregisterFirst = registerOverlayCloser(() => order.push('primero'))
    registerOverlayCloser(() => order.push('segundo'))
    expect(hasOverlay()).toBe(true)
    expect(closeTopOverlay()).toBe(true)
    expect(order).toEqual(['segundo'])
    unregisterFirst()
    expect(hasOverlay()).toBe(false)
    expect(closeTopOverlay()).toBe(false)
  })

  it('retirar un cierre ya ejecutado no afecta a los demás', () => {
    const closed: string[] = []
    const unregister = registerOverlayCloser(() => closed.push('a'))
    registerOverlayCloser(() => closed.push('b'))
    expect(closeTopOverlay()).toBe(true)
    unregister()
    expect(hasOverlay()).toBe(false)
    expect(closed).toEqual(['b'])
  })
})

describe('getHistoryIndex', () => {
  it('sin window devuelve 0', () => {
    expect(typeof window).toBe('undefined')
    expect(getHistoryIndex()).toBe(0)
  })

  it('lee el idx del state del historial y tolera valores raros', () => {
    const g = globalThis as Record<string, unknown>
    const prev = g.window
    try {
      g.window = { history: { state: { idx: 3 } } }
      expect(getHistoryIndex()).toBe(3)
      g.window = { history: { state: null } }
      expect(getHistoryIndex()).toBe(0)
      g.window = { history: { state: { idx: '2' } } }
      expect(getHistoryIndex()).toBe(0)
    } finally {
      if (prev === undefined) delete g.window
      else g.window = prev
    }
  })
})

type MockDeps = BackButtonHandlerDeps & {
  closeTopOverlay: Mock<() => boolean>
  goBack: Mock<() => void>
  exitApp: Mock<() => void>
  onConfirmExit: Mock<() => void>
}

function mockDeps(overrides: Partial<MockDeps> = {}): MockDeps {
  return {
    hasOverlay: () => false,
    closeTopOverlay: vi.fn(() => false),
    getHistoryIndex: () => 0,
    getNow: () => 1000,
    goBack: vi.fn(),
    exitApp: vi.fn(),
    onConfirmExit: vi.fn(),
    ...overrides,
  }
}

describe('createBackButtonHandler', () => {
  it('cierra el overlay y no navega ni sale', () => {
    const deps = mockDeps({
      hasOverlay: () => true,
      closeTopOverlay: vi.fn(() => true),
    })
    const handle = createBackButtonHandler(deps)
    handle()
    expect(deps.closeTopOverlay).toHaveBeenCalledTimes(1)
    expect(deps.goBack).not.toHaveBeenCalled()
    expect(deps.exitApp).not.toHaveBeenCalled()
    expect(deps.onConfirmExit).not.toHaveBeenCalled()
  })

  it('vuelve atrás cuando hay historial', () => {
    const deps = mockDeps({ getHistoryIndex: () => 2 })
    createBackButtonHandler(deps)()
    expect(deps.goBack).toHaveBeenCalledTimes(1)
    expect(deps.exitApp).not.toHaveBeenCalled()
  })

  it('en la raíz avisa al primero y sale al segundo dentro de la ventana', () => {
    let now = 1000
    const deps = mockDeps({ getNow: () => now })
    const handle = createBackButtonHandler(deps)
    handle()
    expect(deps.onConfirmExit).toHaveBeenCalledTimes(1)
    expect(deps.exitApp).not.toHaveBeenCalled()
    now = 2500
    handle()
    expect(deps.exitApp).toHaveBeenCalledTimes(1)
  })

  it('en la raíz vuelve a avisar si el segundo atrás llega tarde', () => {
    let now = 1000
    const deps = mockDeps({ getNow: () => now })
    const handle = createBackButtonHandler(deps)
    handle()
    now = 1000 + EXIT_CONFIRM_WINDOW_MS + 500
    handle()
    expect(deps.onConfirmExit).toHaveBeenCalledTimes(2)
    expect(deps.exitApp).not.toHaveBeenCalled()
  })

  it('cerrar un overlay reinicia el aviso: no sale con un aviso viejo', () => {
    let now = 1000
    let overlay = false
    const deps = mockDeps({
      hasOverlay: () => overlay,
      closeTopOverlay: vi.fn(() => {
        overlay = false
        return true
      }),
      getNow: () => now,
    })
    const handle = createBackButtonHandler(deps)
    handle() // raíz: avisa (lastPressAt = 1000)
    overlay = true
    now = 1500
    handle() // cierra el overlay, reinicia el aviso
    expect(deps.closeTopOverlay).toHaveBeenCalledTimes(1)
    now = 1800
    handle() // raíz otra vez: debe avisar, no salir
    expect(deps.onConfirmExit).toHaveBeenCalledTimes(2)
    expect(deps.exitApp).not.toHaveBeenCalled()
  })
})
