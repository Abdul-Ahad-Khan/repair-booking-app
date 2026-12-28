import { HubConnection, HubConnectionBuilder, LogLevel } from '@microsoft/signalr'
import { useEffect, useRef, useState } from 'react'

export type LiveState = 'connecting' | 'live' | 'lost'

/**
 * Keeps one live connection open while a screen is shown.
 *
 * `join` says what to watch, and runs again after a dropped connection.
 * `onBack` runs then too, because changes may have been missed in between.
 */
export function useLive(
  watchKey: string | null,
  join: (connection: HubConnection) => Promise<unknown>,
  handlers: Record<string, (data: never) => void>,
  onBack: () => void,
  token?: string,
): LiveState {
  const [state, setState] = useState<LiveState>('connecting')
  const latest = useRef({ join, handlers, onBack })
  latest.current = { join, handlers, onBack }
  const events = Object.keys(handlers).join()

  useEffect(() => {
    if (watchKey === null) return
    let closed = false
    let retry: ReturnType<typeof setTimeout>
    const connection = new HubConnectionBuilder()
      .withUrl('/live', { accessTokenFactory: () => token ?? '' })
      .withAutomaticReconnect({ nextRetryDelayInMilliseconds: (c) => Math.min(1000 * 2 ** c.previousRetryCount, 15000) })
      .configureLogging(LogLevel.None)
      .build()

    for (const name of events.split(',')) connection.on(name, (data) => latest.current.handlers[name]?.(data as never))
    connection.onreconnecting(() => !closed && setState('lost'))
    connection.onreconnected(async () => {
      await latest.current.join(connection)
      if (closed) return
      setState('live')
      latest.current.onBack()
    })

    const start = async (again: boolean): Promise<void> => {
      try {
        await connection.start()
        await latest.current.join(connection)
        if (closed) return
        setState('live')
        if (again) latest.current.onBack()
      } catch {
        if (closed) return
        setState('lost')
        retry = setTimeout(() => start(true), 3000)
      }
    }
    const started = start(false)

    return () => {
      closed = true
      clearTimeout(retry)
      started.finally(() => connection.stop())
    }
  }, [watchKey, events, token])

  return state
}
