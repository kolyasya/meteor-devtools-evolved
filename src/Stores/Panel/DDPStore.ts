import debounce from 'lodash.debounce'
import { action, computed, makeObservable, observable, runInAction } from 'mobx'
import { Searchable } from '../Common/Searchable'
import { PanelStore } from '@/Stores/PanelStore'
import { generatePreview } from '@/Utils/MessageFormatter'
import { clearCache } from '@/Bridge'

export class DDPStore extends Searchable<DDPLog> {
  @observable inboundBytes = 0
  @observable outboundBytes = 0
  @observable newLogs: string[] = []

  constructor() {
    super()
    makeObservable(this)
  }

  bufferCallback = (buffer: DDPLog[]) => {
    this.buffer = buffer.map((log: DDPLog) => ({
      ...log,
      preview: generatePreview(
        log.content,
        log.parsedContent as DDPLogContent,
        log.filterType,
      ),
    }))

    this.newLogs.push(...buffer.map(({ id }) => id))

    this.inboundBytes += buffer
      .filter(log => log.isInbound)
      .reduce((sum, log) => sum + (log.size ?? 0), 0)

    this.outboundBytes += buffer
      .filter(log => log.isOutbound)
      .reduce((sum, log) => sum + (log.size ?? 0), 0)

    this.clearNewLogs()
  }

  // eslint-disable-next-line unicorn/consistent-function-scoping
  clearNewLogs = debounce(() => {
    runInAction(() => {
      this.newLogs = []
    })
  }, 1000)

  filterFunction = (collection: DDPLog[], search: string) =>
    collection
      .filter(log => !this.filterRegularExpression.test(log.content))
      .filter(
        log =>
          !search ||
          `${log.content.toLowerCase()}${log.preview ?? ''}`.includes(
            search.toLowerCase(),
          ),
      )

  @action
  clearLogs() {
    this.collection = []
    this.inboundBytes = 0
    this.outboundBytes = 0

    clearCache()
  }

  @computed
  get filterRegularExpression() {
    return new RegExp(
      `"msg":"(${PanelStore.settingStore.activeFilterBlacklist.join('|')})"`,
    )
  }

  @computed
  get subscriptionLogs() {
    return this.collection.filter(
      log =>
        log.parsedContent.msg === 'ready' || log.parsedContent.msg === 'sub',
    )
  }

  /**
   * Reconstruct the current subscription list purely from observed DDP traffic.
   * This avoids the eval round-trip to `Meteor.connection._subscriptions` which
   * SubsManager-based apps may have emptied by the time we query it.
   *
   * Rules:
   *  - A `sub` (outbound) message introduces a subscription.
   *  - The latest `sub` for a given id wins (in case of reconnect re-sub).
   *  - A `nosub` (inbound) or a client-sent `unsub` (outbound) removes it.
   *  - `ready` (inbound) marks specific ids as ready.
   */
  @computed
  get derivedSubscriptions(): IMeteorSubscription[] {
    const subs = new Map<string, IMeteorSubscription>()
    const readyIds = new Set<string>()

    for (const log of this.collection) {
      const c = log.parsedContent
      if (!c?.msg) continue

      if (c.msg === 'sub' && log.isOutbound && c.id) {
        subs.set(c.id, {
          id: c.id,
          name: c.name ?? '',
          params: c.params ?? [],
          // Derived subs that are unsubscribed are deleted from the map
          // (nosub/unsub below), so every entry that survives is active.
          inactive: false,
          ready: readyIds.has(c.id),
        })
      }

      if (c.msg === 'ready' && log.isInbound && c.subs) {
        for (const id of c.subs) {
          readyIds.add(id)
          if (subs.has(id)) {
            subs.set(id, { ...subs.get(id)!, ready: true })
          }
        }
      }

      if (
        (c.msg === 'nosub' && log.isInbound && c.id) ||
        (c.msg === 'unsub' && log.isOutbound && c.id)
      ) {
        subs.delete(c.id)
      }
    }

    return Array.from(subs.values())
  }

  getSubscriptionInit(subscription) {
    return this.subscriptionLogs.find(
      log => log.parsedContent.id === subscription.id,
    )
  }

  getSubscriptionReady(subscription) {
    return this.subscriptionLogs.find(log =>
      log.parsedContent.subs?.includes?.(subscription.id),
    )
  }

  getSubscriptionDuration(subscription) {
    const initLog = this.getSubscriptionInit(subscription)
    const readyLog = this.getSubscriptionReady(subscription)

    if (initLog && readyLog)
      return `${readyLog.timestamp - initLog.timestamp}ms`

    if (readyLog) return `???`

    if (initLog) return `waiting`

    return 'NA'
  }

  getSubscriptionMeta(subscription) {
    return {
      meta: {
        init: this.getSubscriptionInit(subscription),
        ready: this.getSubscriptionReady(subscription),
      },
    }
  }
}
