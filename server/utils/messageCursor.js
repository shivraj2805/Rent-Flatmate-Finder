const { ValidationError } = require('./customErrors')

const MESSAGE_SORT_DESCENDING = Object.freeze({ createdAt: -1, _id: -1 })

const encodeMessageCursor = (message) =>
  Buffer.from(JSON.stringify({
    createdAt: new Date(message.createdAt).toISOString(),
    id: String(message._id),
  })).toString('base64url')

const decodeMessageCursor = (cursor) => {
  try {
    const value = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'))
    const createdAt = new Date(value.createdAt)
    if (!value || !/^[a-f\d]{24}$/i.test(value.id) || !Number.isFinite(createdAt.getTime())) {
      throw new Error('Invalid cursor')
    }
    return { createdAt, id: value.id }
  } catch {
    throw new ValidationError('Invalid message cursor')
  }
}

const getOlderMessageBoundary = (cursor) => {
  const position = decodeMessageCursor(cursor)
  return {
    $or: [
      { createdAt: { $lt: position.createdAt } },
      { createdAt: position.createdAt, _id: { $lt: position.id } },
    ],
  }
}

module.exports = {
  MESSAGE_SORT_DESCENDING,
  encodeMessageCursor,
  decodeMessageCursor,
  getOlderMessageBoundary,
}
