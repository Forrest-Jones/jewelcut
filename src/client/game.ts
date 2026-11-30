import {showShareSheet, showToast} from '@devvit/web/client'
import {DevvitBackend, postComment, wearFlair} from './api.ts'
import {startGame} from './ui.ts'

void startGame(document.getElementById('root') as HTMLElement, {
  kind: 'reddit',
  backend: new DevvitBackend(),
  async share(text) {
    try {
      await showShareSheet({title: 'JewelCut', text, data: text})
      return 'shared'
    } catch {
      try {
        await navigator.clipboard.writeText(text)
        return 'copied'
      } catch {
        return 'failed'
      }
    }
  },
  comment: postComment,
  flair: wearFlair,
  toast: t => showToast(t),
})
