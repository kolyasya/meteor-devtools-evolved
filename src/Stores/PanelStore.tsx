import { action, makeObservable, observable, toJS } from 'mobx'
import React, { createContext, FunctionComponent, useContext } from 'react'
import { BookmarkStore } from './Panel/BookmarkStore'
import { DDPStore } from './Panel/DDPStore'
import { MinimongoStore } from './Panel/MinimongoStore'
import { PanelPage } from '@/Constants'
import { SettingStore } from '@/Stores/Panel/SettingStore'
import { SubscriptionStore } from '@/Stores/Panel/SubscriptionStore'
import { PerformanceStore } from './Panel/PerformanceStore'

export class PanelStoreConstructor {
  @observable selectedTabId: string = PanelPage.DDP

  @observable activeObjectTitle: string | null = null
  @observable activeObject: ViewableObject = null
  @observable.shallow activeStackTrace: StackTrace[] | null = null

  @observable isHelpDrawerVisible = false
  @observable subscriptions: Record<string, IMeteorSubscription> = {}

  @observable gitCommitHash?: string | null = null

  /**
   * The URL of the frame where Meteor was found.  `null` means top frame
   * (default).  Auto-set to the first non-top-frame message that carries
   * frame metadata, so iframes hosting Meteor are picked up automatically.
   */
  @observable meteorFrameUrl: string | null = null

  ddpStore = new DDPStore()
  bookmarkStore = new BookmarkStore()
  minimongoStore = new MinimongoStore()
  subscriptionStore = new SubscriptionStore()
  settingStore = new SettingStore()
  performanceStore = new PerformanceStore()

  constructor() {
    makeObservable(this)

    this.bookmarkStore.sync().catch(console.error)
  }

  @action
  syncSubscriptions(subscriptions: Record<MeteorID, IMeteorSubscription>) {
    this.subscriptionStore.setCollection(Object.values(subscriptions))
  }

  @action
  setActiveObject(viewableObject: ViewableObject, title: string | null = null) {
    this.activeObject = viewableObject
    this.activeObjectTitle = title
  }

  @action
  setActiveStackTrace(trace: StackTrace[] | null) {
    this.activeStackTrace = trace
  }

  @action
  setSelectedTabId(selectedTabId: string) {
    this.selectedTabId = selectedTabId
  }

  @action
  setHelpDrawerVisible(isHelpDrawerVisible: boolean) {
    this.isHelpDrawerVisible = isHelpDrawerVisible
  }

  @action
  getSubscriptionById(id: string) {
    const subs = toJS(this.subscriptions)

    return id in subs ? subs[id] : null
  }

  @action
  setGitCommitHash(hash: string) {
    this.gitCommitHash = hash
  }

  @action
  setMeteorFrameUrl(url: string | null) {
    this.meteorFrameUrl = url
  }

  /**
   * If no Meteor frame has been selected yet and the message originates from a
   * sub-frame, lock onto that frame's URL automatically (first-frame-wins MVP).
   */
  @action
  autoSelectMeteorFrame(message: Message<any>) {
    if (
      this.meteorFrameUrl === null &&
      message.frameUrl &&
      message.isTopFrame === false
    ) {
      this.meteorFrameUrl = message.frameUrl
    }
  }

  /**
   * Returns true when the message is from the currently targeted Meteor frame.
   * Must be called after `autoSelectMeteorFrame` has had a chance to run.
   */
  isFromMeteorFrame(message: Message<any>): boolean {
    // Once locked onto a sub-frame: accept only messages from that frame.
    if (this.meteorFrameUrl !== null) {
      return message.frameUrl === this.meteorFrameUrl
    }

    // No sub-frame Meteor seen yet: only accept top-frame messages.
    return message.isTopFrame !== false
  }
}

export const PanelStore = new PanelStoreConstructor()

const PanelStoreContext = createContext<PanelStoreConstructor | null>(null)

export const PanelStoreProvider: FunctionComponent = ({ children }) => (
  <PanelStoreContext.Provider value={PanelStore}>
    {children}
  </PanelStoreContext.Provider>
)

export const usePanelStore = () => {
  const store = useContext(PanelStoreContext)

  if (!store) {
    throw new Error('Must be used within a provider.')
  }

  return store
}
