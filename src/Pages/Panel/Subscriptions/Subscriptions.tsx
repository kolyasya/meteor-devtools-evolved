import { usePanelStore } from '@/Stores/PanelStore'
import { Hideable } from '@/Utils/Hideable'
import { observer } from 'mobx-react-lite'
import React, { FormEvent, FunctionComponent, useEffect } from 'react'
import { HTMLTable, Tag } from '@blueprintjs/core'
import styled from 'styled-components'
import { sortBy } from 'lodash'
import { syncSubscriptions } from '@/Bridge'
import { StatusBar } from '@/Components/StatusBar'
import { Field } from '@/Components/Field'
import { TextInput } from '@/Components/TextInput'

interface Props {
  isVisible: boolean
}

const Wrapper = styled.div`
  overflow-y: auto !important;

  table,
  tbody {
    width: 100%;
    max-width: 100%;
  }

  tbody {
    font-family: monospace;
  }

  table,
  tbody,
  tr,
  td,
  td span {
    font-size: 11px !important;
  }
`

export const Subscriptions: FunctionComponent<Props> = observer(
  ({ isVisible }) => {
    const panelStore = usePanelStore()

    // Prefer subscriptions derived from DDP traffic — works with SubsManager
    // and any other mechanism.  Fall back to the eval-based store if DDP has
    // no sub records yet (e.g. panel opened after page load with empty cache).
    const ddpDerived = panelStore.ddpStore.derivedSubscriptions
    const storeFallback = panelStore.subscriptionStore.subsWithMeta
    const search = panelStore.subscriptionStore.search

    // hasDerivedSubs drives two things: which list to display, and whether to
    // call syncSubscriptions at all.  The derived path is a live @computed so
    // it never needs an explicit sync; only the eval fallback does.
    const hasDerivedSubs = ddpDerived.length > 0

    // Sync the eval-based fallback when the tab becomes visible OR when the
    // DDP log is cleared (hasDerivedSubs flips false) while the tab is open.
    // Skipped entirely when the derived list is non-empty.
    useEffect(() => {
      if (isVisible && !hasDerivedSubs) syncSubscriptions()
    }, [isVisible, hasDerivedSubs])

    const rawList = hasDerivedSubs
      ? ddpDerived.filter(
          sub =>
            !search ||
            JSON.stringify(sub).toLowerCase().includes(search.toLowerCase()),
        )
      : // storeFallback is already filtered by search via Searchable.filtered.
        storeFallback

    const subscriptions = sortBy(
      rawList,
      sub => panelStore.ddpStore.getSubscriptionInit(sub)?.timestamp ?? 0,
    )

    return (
      <Hideable isVisible={isVisible}>
        <Wrapper className='mde-content'>
          <HTMLTable condensed interactive>
            <thead>
              <tr>
                <th>ID</th>
                <th>Name</th>
                <th>Params</th>
                <th>Active</th>
                <th>Ready</th>
                <th>Duration</th>
              </tr>
            </thead>
            <tbody>
              {subscriptions.map(subscription => {
                const duration =
                  panelStore.ddpStore.getSubscriptionDuration(subscription)

                return (
                  <tr
                    key={subscription.id}
                    onClick={() =>
                      panelStore.setActiveObject(
                        {
                          params: subscription.params,
                        },
                        `${subscription.name} [${subscription.id}]`,
                      )
                    }
                  >
                    <td>
                      <Tag minimal>{subscription.id}</Tag>
                    </td>
                    <td>
                      <Tag style={{ maxWidth: '25vw' }} minimal>
                        {subscription.name}
                      </Tag>
                    </td>
                    <td>
                      <Tag style={{ maxWidth: '25vw' }} minimal>
                        {JSON.stringify(subscription.params)}
                      </Tag>
                    </td>
                    <td>
                      <Tag
                        minimal
                        intent={subscription.inactive ? 'warning' : 'success'}
                      >
                        {JSON.stringify(!subscription.inactive)}
                      </Tag>
                    </td>
                    <td>
                      <Tag
                        minimal
                        intent={subscription.ready ? 'success' : 'warning'}
                      >
                        {JSON.stringify(subscription.ready)}
                      </Tag>
                    </td>
                    <td>
                      <Tag minimal>{duration}</Tag>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </HTMLTable>
        </Wrapper>

        <StatusBar>
          <TextInput
            icon='search'
            placeholder='Search...'
            onChange={(event: FormEvent<HTMLInputElement>) =>
              panelStore.subscriptionStore.pagination.setSearch(
                event.currentTarget.value,
              )
            }
          />

          <div className='right-group'>
            <Field icon='feed-subscribed'>{subscriptions.length}</Field>
          </div>
        </StatusBar>
      </Hideable>
    )
  },
)
