const getMessageId = (message) => message?._id == null ? '' : String(message._id)

const compareMessagesChronologically = (left, right) => {
  const leftTime = new Date(left.createdAt).getTime()
  const rightTime = new Date(right.createdAt).getTime()
  const timeDifference = (Number.isFinite(leftTime) ? leftTime : 0) - (Number.isFinite(rightTime) ? rightTime : 0)
  if (timeDifference !== 0) return timeDifference

  const leftId = getMessageId(left)
  const rightId = getMessageId(right)
  return leftId < rightId ? -1 : leftId > rightId ? 1 : 0
}

const mergeMessagesById = (...messageLists) => {
  const messagesById = new Map()
  for (const messages of messageLists) {
    for (const message of messages || []) {
      const id = getMessageId(message)
      if (!id) continue
      messagesById.set(id, { ...messagesById.get(id), ...message })
    }
  }

  return [...messagesById.values()].sort(compareMessagesChronologically)
}

export { mergeMessagesById }
