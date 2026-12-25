import { App } from '@capacitor/app'
import { Capacitor, registerPlugin } from '@capacitor/core'

declare const __APP_BUILD_ID__: string

interface PlayUpdates {
  check(): Promise<{ status: 'current' | 'immediate' | 'inProgress' | 'store' }>
  startImmediate(): Promise<void>
  openStore(): Promise<void>
}

const play = registerPlugin<PlayUpdates>('AppUpdates')
const reloadKey = 'hubUpdate'
let checkBeforeGame: (() => Promise<void>) | undefined

export function checkBoosterLaunch() {
  return checkBeforeGame?.() ?? Promise.resolve()
}

async function checkWebVersion(signal: AbortSignal, retry: boolean) {
  const url = new URL(import.meta.env.BASE_URL + 'app-version.json', document.baseURI)
  url.searchParams.set('launch', String(Date.now()))
  const response = await fetch(url, { cache: 'no-store', signal })
  if (!response.ok) throw new Error('Version check failed')
  const latest = (await response.json())?.buildId
  if (typeof latest !== 'string' || !latest.trim()) throw new Error('Missing version')

  const page = new URL(location.href)
  if (latest === __APP_BUILD_ID__) {
    if (page.searchParams.has(reloadKey)) {
      page.searchParams.delete(reloadKey)
      history.replaceState(history.state, '', page)
    }
    return 'current'
  }

  // Keep the route, and allow only one automatic refresh if a CDN is still
  // serving the old HTML. A manual retry can request a fresh copy again.
  if (page.searchParams.has(reloadKey) && !retry) return 'stale'
  page.searchParams.set(reloadKey, String(Date.now()))
  location.replace(page)
  return 'reloading'
}

export function initializeUpdateGate(): Promise<void> {
  const android = Capacitor.getPlatform() === 'android'
  if (!android && (Capacitor.isNativePlatform() || import.meta.env.DEV)) return Promise.resolve()

  const dialog = document.querySelector<HTMLDialogElement>('#app-update-gate')!
  const title = dialog.querySelector<HTMLElement>('#update-title')!
  const message = dialog.querySelector<HTMLElement>('#update-message')!
  const actions = dialog.querySelector<HTMLElement>('.game-asset-gate__actions')!
  const action = dialog.querySelector<HTMLButtonElement>('#update-action')!
  const store = dialog.querySelector<HTMLButtonElement>('#update-store')!
  let attempt = 0
  let lastPrompt: 'immediate' | 'inProgress' | undefined
  let active: AbortController | undefined
  let unlock: () => void
  const ready = new Promise<void>(resolve => { unlock = resolve })
  let pendingLaunch: Promise<void> | undefined
  let allowLaunch: (() => void) | undefined

  // A new player can open Booster Math hours after the Hub's original startup check.
  checkBeforeGame = () => {
    if (!android && !navigator.onLine) return Promise.resolve()
    if (!pendingLaunch) {
      pendingLaunch = new Promise<void>(resolve => { allowLaunch = resolve })
      if (!dialog.open) void check()
    }
    return pendingLaunch
  }

  function show(heading: string, detail: string, button?: string) {
    title.textContent = heading
    message.textContent = detail
    actions.hidden = !button
    action.textContent = button ?? ''
    store.hidden = !android
    if (!dialog.open) dialog.showModal()
    if (button) action.focus()
  }

  function pause() {
    attempt++
    active?.abort()
  }

  async function check(retry = false) {
    pause()
    const id = attempt
    const controller = new AbortController()
    active = controller
    show('Checking for updates…', 'Getting your learning hub ready.')
    const timer = window.setTimeout(() => {
      if (id !== attempt) return
      pause()
      show('Couldn’t check for updates', 'Check your internet connection and try again before playing.', 'Try again')
    }, 12000)

    try {
      if (!navigator.onLine) throw new Error('Offline')
      const status = android
        ? (await play.check()).status
        : await checkWebVersion(controller.signal, retry)
      if (id !== attempt) return
      if (status === 'current') {
        lastPrompt = undefined
        dialog.close()
        unlock()
        allowLaunch?.()
        allowLaunch = undefined
        pendingLaunch = undefined
      } else if (status === 'reloading') {
        show('Updating…', 'The latest version is loading.', 'Reload now')
      } else if (status === 'stale') {
        show('Update needed', 'The new version isn’t ready yet. Try again in a moment.', 'Try again')
      } else if (status === 'store' || status === 'immediate' || status === 'inProgress') {
        show('Update needed', 'Install the latest version from Google Play to keep playing.',
          status === 'store' ? 'Check again' : 'Update now')
        if (status !== 'store' && (lastPrompt !== status || retry)) {
          lastPrompt = status
          // Always fetch a fresh offer on retry. Returning from Play (including
          // cancellation) must recheck, never launch the same prompt in a loop.
          await play.startImmediate().catch(() => {
            if (id === attempt) message.textContent = 'Open Google Play to finish the update, then come back.'
          })
        }
      } else {
        throw new Error('Unknown update status')
      }
    } catch {
      if (id !== attempt) return
      show('Couldn’t check for updates', android
        ? 'Connect to the internet and make sure you’re signed in to Google Play. Then try again.'
        : 'Check your internet connection and try again before playing.', 'Try again')
    } finally {
      clearTimeout(timer)
    }
  }

  dialog.addEventListener('cancel', event => event.preventDefault())
  action.onclick = () => void check(true)
  store.onclick = () => {
    void play.openStore().catch(() => {
      message.textContent = 'Open the Play Store and look for La’s Homeschool Hub.'
    })
  }

  const resume = () => void check()
  if (android) {
    void App.addListener('pause', pause)
    void App.addListener('resume', resume)
  } else {
    document.addEventListener('visibilitychange', () => document.hidden ? pause() : resume())
    window.addEventListener('pageshow', event => { if (event.persisted) resume() })
  }
  window.addEventListener('online', () => { if (dialog.open && !document.hidden) resume() })
  resume()
  return ready
}
