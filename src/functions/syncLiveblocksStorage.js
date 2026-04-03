import { app } from '@azure/functions'
import { webhookYDocHandler, webhookStorageHandler, getYjsDocumentAsBinary, getYdocStorage, getLiveblocksStorage } from '../services/liveblocks.js'
import { loadAzureConfig } from '../services/config.js'
import { convertLiveblocksToScratchPad } from '../utils/getScratchpad.js'
import { convertMeshListToGraph } from '../utils/getGraph.js'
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
    if (!rawBody) {
      return {
        status: 400,
        jsonBody: { error: 'Request body is required' }
      }
    }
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
    const { roomId } = data
    if (!roomId) {
      return {
        status: 400,
        jsonBody: { error: "'data.roomId' is required" }
      }
    }
    context.log(`Event: ${type} | Room: ${roomId} | StorageType: ${storageType}`)
    const resolveAccessToken = (config, updatedBy) =>
      getCustomToken(config, updatedBy?.trim() || process.env.DEFAULT_USER_ID)

    try {
      if (storageType === 'ydoc') {
        const yjsDocument = await getYjsDocumentAsBinary(roomId)
        const markdownKeyThemes = await getYdocStorage(yjsDocument, 'input')
        const markdownSummary = await getYdocStorage(yjsDocument, 'output')
        const updatedBy = await getYdocStorage(yjsDocument, 'updatedBy')
        const accessToken = resolveAccessToken(config, updatedBy)
        if (accessToken) {
          // For YDoc updates, we can assume it's always related to key themes and summary, so we can send both in the body without checking for changes to save an extra read from Liveblocks Storage
          await triggerWorkflow({ roomId, accessToken, body: { left_data: { key_themes: markdownKeyThemes }, right_data: { markdown: markdownSummary } } })
        }
      } else if (storageType === 'storage') {
        const storageData = await getLiveblocksStorage(roomId, { storageType }, context)
        const updatedBy = storageData?.whiteboard?.meshList?.updatedBy || storageData?.graph?.meshList?.updatedBy
        const accessToken = resolveAccessToken(config, updatedBy)
        if (accessToken) {
          const whiteboard = convertLiveblocksToScratchPad(storageData)
          const graph = convertMeshListToGraph(storageData)
          const hasWhiteboard = whiteboard?.categories?.some(cat => cat.notes?.length > 0)
          const hasGraph = graph?.nodes?.length > 0
           // If both whiteboard and graph are empty, we can skip triggering the workflow to save resources
          if (!hasWhiteboard && !hasGraph) {
            context.log(`Room ${roomId}: whiteboard and graph are both empty, skipping workflow`)
          } else {
            // build body only with the data that changed to minimize payload size
            const left_data = {}
            if (hasWhiteboard) left_data.scratch_pad = whiteboard
            if (hasGraph) left_data.graph = graph
            await triggerWorkflow({ roomId, accessToken, body: { left_data } })
          }
        }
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
