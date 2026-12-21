const test = require('node:test')
const assert = require('node:assert/strict')
const { encodeMessageCursor, decodeMessageCursor } = require('../server/utils/messageCursor')

test('message cursor round trips timestamp and message id', () => {
  const message = { _id: '507f1f77bcf86cd799439011', createdAt: '2026-12-21T10:30:00.000Z' }
  assert.deepEqual(decodeMessageCursor(encodeMessageCursor(message)), {
    createdAt: new Date(message.createdAt),
    id: message._id,
  })
})

test('message cursor rejects malformed data', () => {
  assert.throws(() => decodeMessageCursor('not-a-valid-cursor'), {
    message: 'Invalid message cursor',
    statusCode: 400,
  })
})
