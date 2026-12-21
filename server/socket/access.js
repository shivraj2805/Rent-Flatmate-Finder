const authenticateSocket = async (socket, User, jwt, jwtSecret) => {
  const token = socket.handshake.auth?.token || socket.handshake.query?.token
  if (!token) throw new Error('Authentication error: Token missing')
  if (!jwtSecret) throw new Error('Authentication error: JWT secret unavailable')

  const decoded = jwt.verify(token, jwtSecret)
  const user = await User.findById(decoded.id).select('_id role isActive')
  if (!user || !user.isActive) {
    throw new Error('Authentication error: Account is unavailable')
  }

  return { ...decoded, id: user._id.toString(), role: user.role }
}

const authorizeChatRoom = async (userId, roomId, User, Chat) => {
  const user = await User.findById(userId).select('_id isActive')
  if (!user || !user.isActive) {
    return { allowed: false, reason: 'Account is unavailable' }
  }

  const chat = await Chat.findById(roomId).populate('interest')
  if (!chat) return { allowed: false, reason: 'Chat room not found' }
  if (!chat.interest || chat.interest.status !== 'accepted') {
    return { allowed: false, reason: 'Chat is only available for accepted interest requests' }
  }

  const isParticipant =
    chat.tenant.toString() === userId.toString() ||
    chat.owner.toString() === userId.toString()
  if (!isParticipant) return { allowed: false, reason: 'Unauthorized to join this chat room' }

  return { allowed: true }
}

const disconnectUserSockets = (io, onlineUsers, userId) => {
  if (!io) return 0

  const socketIds = onlineUsers.get(String(userId))
  if (!socketIds) return 0

  let disconnected = 0
  for (const socketId of [...socketIds]) {
    const socket = io.sockets.sockets.get(socketId)
    if (socket) {
      socket.emit('error', 'Account is unavailable')
      socket.disconnect(true)
      disconnected += 1
    }
  }
  return disconnected
}

module.exports = { authenticateSocket, authorizeChatRoom, disconnectUserSockets }
