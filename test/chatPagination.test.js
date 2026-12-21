const test = require('node:test')
const assert = require('node:assert/strict')
const Chat = require('../server/models/Chat')
const Message = require('../server/models/Message')
const chatService = require('../server/services/chatService')

test('pagination cursor and database sort keep equal timestamps in stable ID order', async () => {
  const originalFindChat = Chat.findById
  const originalFindMessages = Message.find
  const timestamp = new Date('2026-12-21T10:30:00.000Z')
  const allMessages = ['...003', '...002', '...001'].map((suffix) => ({
    _id: `507f1f77bcf86cd799439${suffix.slice(-3)}`,
    createdAt: timestamp,
  }))
  const observedSorts = []

  Chat.findById = () => ({
    populate: async () => ({
      tenant: 'tenant-1',
      owner: 'owner-1',
      interest: { status: 'accepted' },
    }),
  })
  Message.find = (query) => {
    let sortOrder
    return {
      populate() { return this },
      sort(order) { sortOrder = order; observedSorts.push(order); return this },
      async limit(size) {
        let messages = [...allMessages]
        if (query.$or) {
          const [olderTimestamp, sameTimestamp] = query.$or
          const boundaryId = sameTimestamp._id.$lt
          messages = messages.filter((message) =>
            message.createdAt < olderTimestamp.createdAt.$lt ||
            (message.createdAt.getTime() === sameTimestamp.createdAt.getTime() && message._id < boundaryId),
          )
        }
        messages.sort((left, right) => {
          const byTime = right.createdAt.getTime() - left.createdAt.getTime()
          return byTime || (left._id < right._id ? 1 : left._id > right._id ? -1 : 0)
        })
        assert.deepEqual(sortOrder, { createdAt: -1, _id: -1 })
        return messages.slice(0, size)
      },
    }
  }

  try {
    const firstPage = await chatService.getChatMessages('chat-1', 'tenant-1', 2)
    const secondPage = await chatService.getChatMessages('chat-1', 'tenant-1', 2, firstPage.nextCursor)

    assert.deepEqual(firstPage.messages.map((message) => message._id), [allMessages[0]._id, allMessages[1]._id])
    assert.deepEqual(secondPage.messages.map((message) => message._id), [allMessages[2]._id])
    assert.equal(firstPage.hasMore, true)
    assert.equal(secondPage.hasMore, false)
    assert.equal(observedSorts.length, 2)
  } finally {
    Chat.findById = originalFindChat
    Message.find = originalFindMessages
  }
})

test('message merge deduplicates overlapping older pages and live socket events', async () => {
  const { mergeMessagesById } = await import('../client/src/utils/chatMessages.js')
  const createdAt = '2026-12-21T10:30:00.000Z'
  const oldest = { _id: 'message-1', createdAt, content: 'oldest' }
  const overlap = { _id: 'message-2', createdAt, content: 'initial' }
  const newest = { _id: 'message-3', createdAt, content: 'newest' }

  const merged = mergeMessagesById(
    [overlap, newest],
    [oldest, { ...overlap, content: 'populated older page' }],
    [{ ...overlap, content: 'real-time copy' }],
  )

  assert.deepEqual(merged.map((message) => message._id), [oldest._id, overlap._id, newest._id])
  assert.equal(new Set(merged.map((message) => message._id)).size, merged.length)
  assert.equal(merged[1].content, 'real-time copy')
})
