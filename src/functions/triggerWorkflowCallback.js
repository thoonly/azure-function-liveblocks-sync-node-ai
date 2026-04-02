import { app } from '@azure/functions'
import { serve } from '@upstash/workflow'
import { Receiver } from '@upstash/qstash'

const receiver = new Receiver({
  currentSigningKey: process.env.QSTASH_CURRENT_SIGNING_KEY,
  nextSigningKey: process.env.QSTASH_NEXT_SIGNING_KEY
})

const sendToNodeAIApi = async (payload, { roomId, accssToken }) => {
  const url = process.env.NODE_AI_API_URL
  if (!url) {
    throw new Error('NODE_AI_API_URL environment variable is not set')
  }
  console.log(`Sending to NODE-AI API for room: ${roomId}`)
  const response = await fetch(url + '/' + roomId, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accssToken}`
    },
    body: JSON.stringify({ payload })
  })

  if (!response.ok) {
    throw new Error(`NODE-AI API responded with ${response.status}`)
  }

  return response.json()
}

const { handler: workflowHandler } = serve(
  async (workflowContext) => {
    try {
      const { roomId, accssToken, body } = workflowContext.requestPayload
      const result = await workflowContext.run('process-update', async () => {
        console.log(body)
        await sendToNodeAIApi(body, { roomId, accssToken }) // Pass the entire body object to sendToNodeAIApi
        return { roomId, processed: true }
      })
      if (result.return) {
        return
      }
    } catch (error) {
      error.message = `Workflow error: ${error.message}`
      throw error
    }
  },
  { receiver }
)

app.http('unStashWorkflow', {
  methods: ['POST'],
  authLevel: 'anonymous', // must be anonymous — QStash calls this endpoint directly
  route: 'trigger-workflow/{roomId}',
  handler: workflowHandler
})
