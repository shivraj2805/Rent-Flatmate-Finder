import api from './api'

const chatService = {
  /**
   * Fetch all chats for logged in user
   */
  getChats: async () => {
    const response = await api.get('/chats')
    return response.data
  },

  /**
   * Get historical messages for a chat
   */
  getMessages: async (chatId, params = {}) => {
    const response = await api.get(`/chats/${chatId}/messages`, { params })
    return response.data
  },

  /**
   * Post a new message
   */
  sendMessage: async (chatId, content, replyToId = null) => {
    const response = await api.post('/messages', { chatId, content, replyToId })
    return response.data
  },
}

export default chatService
