import { Client } from '@upstash/workflow'

const workflowClient = new Client({
  baseUrl: process.env.QSTASH_URL,
  token: process.env.QSTASH_TOKEN
})

export const triggerWorkflow = async (body) => {
  const { roomId } = body
  if (!roomId) {
    throw new Error('roomId is required to trigger the workflow')
  }
  return await workflowClient.trigger({
    url: process.env.TRIGGER_WORKFLOW_URL + `/${roomId}`,
    label: 'custom-label',
    body,
    headers: {
      'Content-Type': 'application/json'
    },
    delay: '5s', // Delay in seconds before the workflow is executed
    retries: 0,
    keepTriggerConfig: true
  })
}
