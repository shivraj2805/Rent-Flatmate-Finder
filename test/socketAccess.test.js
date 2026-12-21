const test = require('node:test')
const assert = require('node:assert/strict')
const {
  authenticateSocket,
  authorizeChatRoom,
  disconnectUserSockets,
} = require('../server/socket/access')

const makeUserModel = (user) => ({
  findById: () => ({ select: async () => user }),
})

const makeChatModel = (chat) => ({
  findById: () => ({ populate: async () => chat }),
})

test('socket authentication rejects inactive and deleted users', async () => {
  const jwt = { verify: () => ({ id: 'tenant-1', role: 'tenant' }) }
  const socket = { handshake: { auth: { token: 'valid-token' } } }

  await assert.rejects(
    authenticateSocket(socket, makeUserModel({ _id: 'tenant-1', role: 'tenant', isActive: false }), jwt, 'secret'),
    /Account is unavailable/,
  )
  await assert.rejects(
    authenticateSocket(socket, makeUserModel(null), jwt, 'secret'),
    /Account is unavailable/,
  )
})

test('socket room authorization rechecks account, accepted interest, and participation', async () => {
  const room = {
    tenant: 'tenant-1',
    owner: 'owner-1',
    interest: { status: 'accepted' },
  }
  const activeUser = makeUserModel({ _id: 'tenant-1', isActive: true })
  const acceptedChat = makeChatModel(room)

  assert.deepEqual(await authorizeChatRoom('tenant-1', 'chat-1', activeUser, acceptedChat), { allowed: true })
  assert.deepEqual(await authorizeChatRoom('outsider-1', 'chat-1', makeUserModel({ _id: 'outsider-1', isActive: true }), acceptedChat), {
    allowed: false,
    reason: 'Unauthorized to join this chat room',
  })
  assert.deepEqual(await authorizeChatRoom('tenant-1', 'chat-1', makeUserModel({ _id: 'tenant-1', isActive: false }), acceptedChat), {
    allowed: false,
    reason: 'Account is unavailable',
  })
  assert.deepEqual(await authorizeChatRoom('tenant-1', 'chat-1', activeUser, makeChatModel({ ...room, interest: { status: 'pending' } })), {
    allowed: false,
    reason: 'Chat is only available for accepted interest requests',
  })
})

test('account disconnection closes every tracked socket for that user', () => {
  const disconnected = []
  const onlineUsers = new Map([['tenant-1', new Set(['socket-1', 'socket-2'])]])
  const io = {
    sockets: {
      sockets: new Map([
        ['socket-1', { emit: () => {}, disconnect: () => disconnected.push('socket-1') }],
        ['socket-2', { emit: () => {}, disconnect: () => disconnected.push('socket-2') }],
      ]),
    },
  }

  assert.equal(disconnectUserSockets(io, onlineUsers, 'tenant-1'), 2)
  assert.deepEqual(disconnected.sort(), ['socket-1', 'socket-2'])
})
