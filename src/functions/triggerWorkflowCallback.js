import { app } from '@azure/functions'
import { serve } from '@upstash/workflow'
import { Receiver } from '@upstash/qstash'

const receiver = new Receiver({
  currentSigningKey: process.env.QSTASH_CURRENT_SIGNING_KEY,
  nextSigningKey: process.env.QSTASH_NEXT_SIGNING_KEY
})

const sendToNodeAIApi = async (payload, { roomId, accessToken }) => {
  const url = process.env.NODE_AI_API_URL
  if (!url) {
    throw new Error('NODE_AI_API_URL environment variable is not set')
  }
  try {
    const response = await fetch(url + '/' + roomId, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`
      },
      body: JSON.stringify(payload)
    })

    return response.json()
  } catch (error) {
    console.error('Error sending to NODE-AI API:', error)
    throw error
  }
}

const { handler: workflowHandler } = serve(
  async (workflowContext) => {
    const { roomId, accessToken, body } = workflowContext.requestPayload
    await workflowContext.run('process-update', async () => {
      await sendToNodeAIApi(body, { roomId, accessToken })
    })
  },
  { receiver }
)

app.http('unStashWorkflow', {
  methods: ['POST'],
  authLevel: 'anonymous', // must be anonymous — QStash calls this endpoint directly
  route: 'trigger-workflow/{roomId}',
  handler: async (request, context) => {
    try {
      return await workflowHandler(request, context)
    } catch (error) {
      context.log(`Workflow handler error: ${error.message}`)
      return { status: 500, jsonBody: { error: error.message } }
    }
  }
})
