import { Liveblocks, WebhookHandler } from '@liveblocks/node'
import * as Y from 'yjs'
import { yXmlFragmentToProseMirrorRootNode } from 'y-prosemirror'
import { Markdown, MarkdownManager } from '@tiptap/markdown'
import { getSchema } from '@tiptap/core'
import Document from '@tiptap/extension-document'
import Paragraph from '@tiptap/extension-paragraph'
import Text from '@tiptap/extension-text'
import Bold from '@tiptap/extension-bold'
import Italic from '@tiptap/extension-italic'
import Heading from '@tiptap/extension-heading'
import Blockquote from '@tiptap/extension-blockquote'
import CodeBlock from '@tiptap/extension-code-block'
import HorizontalRule from '@tiptap/extension-horizontal-rule'
import HardBreak from '@tiptap/extension-hard-break'
import Image from '@tiptap/extension-image'
import Link from '@tiptap/extension-link'
import Code from '@tiptap/extension-code'
import { BulletList, ListItem, OrderedList } from '@tiptap/extension-list' // ✅ new in v3
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table'

let _client = null 
function getClient() {
  if (!_client) {
    const secret = process.env.LIVEBLOCKS_SECRET_KEY
    if (!secret) {
      throw new Error('LIVEBLOCKS_SECRET_KEY environment variable is not set')
    }
    _client = new Liveblocks({ secret })
  }
  return _client
}



export const webhookYDocHandler = new WebhookHandler(process.env.LIVEBLOCKS_WEBHOOK_SECRET_YDOC)
export const webhookStorageHandler = new WebhookHandler(process.env.LIVEBLOCKS_WEBHOOK_SECRET_STORAGE)

export async function getYjsDocumentAsBinary(roomId) {
  const client = getClient()
  try {
    return await client.getYjsDocumentAsBinaryUpdate(roomId, { format: false })
  } catch (error) {
    throwLiveblocksError(error)
  }
}

/**
 * Fetches storage data for a given Liveblocks room.
 * @param {string} roomId - The Liveblocks room ID
 * @param {object} options
 * @param {"storage"|"ydoc"} options.storageType - Which storage type to read
 * @param {object} context - Azure Function context for logging
 * @returns {Promise<object>} Parsed storage data
 */
export async function getLiveblocksStorage(roomId, { storageType = 'storage' } = {}, context) {
  const client = getClient()

  if (storageType === 'ydoc') {
    return fetchYdoc(client, roomId, context)
  }

  return fetchStorage(client, roomId, context)
}

async function fetchStorage(client, roomId, context) {
  context.log(`Fetching Liveblocks storage for room: ${roomId}`)

  try {
    const response = await client.getStorageDocument(roomId, 'json')
    return response
  } catch (error) {
    throwLiveblocksError(error)
  }
}

async function fetchYdoc(client, roomId, context) {
  context.log(`Fetching Liveblocks ydoc for room: ${roomId}`)

  try {
    const result = await client.getYjsDocument(roomId, { format: false })
    return result
  } catch (error) {
    throwLiveblocksError(error)
  }
}

// Add to your extensions array:

const extensions = ([
  Markdown,
  Document,
  Paragraph,
  Text,
  Bold,
  Italic,
  Heading.configure({ levels: [1, 2, 3] }),
  Blockquote,
  CodeBlock,
  HorizontalRule,
  HardBreak,
  Image,
  Link,
  Code,
  BulletList, ListItem, OrderedList, // ✅ includes bulletList + orderedList + listItem with Markdown support
  Table, TableCell, TableHeader, TableRow
  
])

const schema = getSchema(extensions)

export const getYdocStorage = async (yjsDocument,field) => {
  try {
    const yDoc = new Y.Doc()
    Y.applyUpdate(yDoc, new Uint8Array(yjsDocument))
    const yxmlFragment = yDoc.getXmlFragment(field)
    const prosemirrorNode = yXmlFragmentToProseMirrorRootNode(yxmlFragment, schema)
    //  Convert ProseMirror Node → Tiptap JSON
    const tiptapJSON = prosemirrorNode.toJSON()
    //  Set up MarkdownManager with same extensions
    const markdownManager = new MarkdownManager()
    extensions.forEach((ext) => markdownManager.registerExtension(ext))

    //  Serialize JSON → Markdown
    const markdown = markdownManager.serialize(tiptapJSON)
    return markdown
  } catch (error) {
    console.log('Webhook Error', error)
  }
}

function throwLiveblocksError(error) {
  const status = error?.status ?? error?.response?.status
  const message = error?.message ?? 'Unknown Liveblocks error'
  const err = new Error(`Liveblocks error: ${message}`)
  if (status) err.status = status
  throw err
}

