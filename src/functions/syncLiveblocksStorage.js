import { app } from '@azure/functions'
import { webhookYDocHandler, webhookStorageHandler, getYjsDocumentAsBinary, getYdocStorage, getLiveblocksStorage } from '../services/liveblocks.js'
import { loadAzureConfig } from '../services/config.js'
import { convertLiveblocksToScratchPad } from '../utils/getScratchpad.js'
import { getCustomToken } from '../utils/getCustomToken.js'
import { triggerWorkflow } from '../services/upstash.js'
let _configPromise = null
function getConfig() {
  if (!_configPromise) {
    _configPromise = loadAzureConfig()
  }
  return _configPromise
}
app.http('syncLiveblocksStorage', {
  methods: ['POST'],
  authLevel: 'function',
  route: 'sync/{storageType}',
  handler: async (request, context) => {
    const config = await getConfig()
    const storageType = request.params.storageType

    const VALID_STORAGE_TYPES = ['ydoc', 'storage']
    if (!storageType || !VALID_STORAGE_TYPES.includes(storageType)) {
      return {
        status: 400,
        jsonBody: {
          error: `Invalid storageType '${storageType}'. Supported types: ${VALID_STORAGE_TYPES.join(', ')}`
        }
      }
    }

    const rawBody = await request.text()

    const handler = storageType === 'ydoc' ? webhookYDocHandler : webhookStorageHandler

    let event
    if (process.env.SKIP_WEBHOOK_VERIFY === 'true') {
      context.log('Webhook verification skipped (SKIP_WEBHOOK_VERIFY=true)')
      event = JSON.parse(rawBody)
    } else {
      try {
        event = handler.verifyRequest({
          headers: request.headers,
          rawBody
        })
      } catch (err) {
        context.log(`Webhook verification failed: ${err.message}`)
        return {
          status: 400,
          jsonBody: { error: 'Could not verify webhook call' }
        }
      }
    }

    const { type, data } = event
    const { appId, projectId, roomId, updatedAt } = data

    if (!roomId) {
      return {
        status: 400,
        jsonBody: { error: "'data.roomId' is required" }
      }
    }

    context.log(`Event: ${type} | Room: ${roomId} | StorageType: ${storageType}`)

    try {
      let scratchPad
      if (storageType === 'ydoc' && roomId === '1df7ae4f-50ba-49e4-b03a-bab80269e020') {
        const yjsDocument = await getYjsDocumentAsBinary(roomId)
        const markdownKeyThemes = await getYdocStorage(yjsDocument, 'input')
        const markdownSummary = await getYdocStorage(yjsDocument, 'output')
        const updatedBy = await getYdocStorage(yjsDocument, 'updatedBy')
        if (updatedBy) {
          const accssToken = getCustomToken(config, updatedBy)
          await triggerWorkflow({ roomId, accssToken, body: { left_data: { key_themes: markdownKeyThemes }, right_data: { markdown: markdownSummary } } })
        }
      } else if (storageType === 'storage' && roomId === '1df7ae4f-50ba-49e4-b03a-bab80269e020') {
        const storageData = await getLiveblocksStorage(roomId, { storageType }, context)
        scratchPad = convertLiveblocksToScratchPad(storageData)
        await triggerWorkflow({ roomId, accssToken, body: { left_data: { scratchPad } } })
      }

      return {
        status: 200,
        jsonBody: {
          message: 'Sync completed successfully',
          roomId
        }
      }
    } catch (error) {
      context.log(`Error syncing room ${roomId}: ${error.message}`)

      if (error.status === 404) {
        return {
          status: 404,
          jsonBody: { error: `Room '${roomId}' not found in Liveblocks` }
        }
      }

      return {
        status: 500,
        jsonBody: { error: 'Internal server error', details: error.message }
      }
    }
  }
})
